"""
系统信息API模块

提供系统运行环境信息的查看功能，包括：
1. 操作系统信息
2. Python版本信息
3. 框架版本信息
4. 数据库信息
5. 媒体库统计
6. 系统性能信息
"""

import math
import os
import sys
import platform
import threading
import time
import psutil
from pathlib import Path
from fastapi import APIRouter, Depends, Request
from fastapi.responses import HTMLResponse
from sqlalchemy.orm import Session
from sqlalchemy import func, select, text
from typing import Dict, Any
from ..core.admin_path import get_request_admin_path
from ..core.config import settings
from ..core.database import get_db, resolve_sqlite_database_path
from ..core.security import get_current_user, require_admin_user
from ..core.template_filters import get_templates
from ..models import Media
from ..schemas import User

router = APIRouter()
templates = get_templates()

# psutil 的 interval=None 首次调用只返回 0.0，模块加载时先建立采样基准；
# 之后按「距上次采样的间隔」返回利用率，避免每个系统信息请求固定阻塞 100ms。
_CPU_SAMPLE_LOCK = threading.Lock()
_CPU_SAMPLE_CACHE: dict[str, float] = {"at": 0.0, "value": 0.0}
CPU_SAMPLE_MIN_INTERVAL_SECONDS = 1.0
psutil.cpu_percent(interval=None)


def _warm_psutil_swap_cache() -> None:
    """Windows 上首次读取交换分区需要几百毫秒，放到后台预热，避免首个系统信息请求承担冷启动。"""
    try:
        psutil.swap_memory()
    except Exception:
        pass


threading.Thread(target=_warm_psutil_swap_cache, name="psutil-swap-warmup", daemon=True).start()


def _cpu_usage_percent() -> float:
    """一秒内的重复请求复用同一次采样，避免并发调用互相重置 psutil 的全局基准。"""
    now = time.monotonic()
    with _CPU_SAMPLE_LOCK:
        value = _CPU_SAMPLE_CACHE["value"]
        if value and now - _CPU_SAMPLE_CACHE["at"] < CPU_SAMPLE_MIN_INTERVAL_SECONDS:
            return value
        value = float(psutil.cpu_percent(interval=None))
        _CPU_SAMPLE_CACHE["at"] = now
        _CPU_SAMPLE_CACHE["value"] = value
        return value


def system_info_page(
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin_user)
):
    """
    系统信息页面
    
    显示完整的系统运行环境信息
    """
    # 收集系统信息
    system_info = get_system_info(db)
    
    return templates.TemplateResponse(request, "admin/system_info.html", {
        "request": request,
        "user": current_user,
        "system_info": system_info,
        "admin_path": get_request_admin_path(request),
    })


def get_system_info_api(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin_user)
):
    """
    获取系统信息API接口
    
    用于主动更新系统信息，返回JSON格式数据
    """
    from fastapi.responses import JSONResponse
    
    try:
        # 收集最新的系统信息
        system_info = get_system_info(db)
        
        return JSONResponse({
            "success": True,
            "data": system_info,
            "message": "系统信息更新成功",
            "timestamp": __import__('datetime').datetime.now().isoformat()
        })
        
    except Exception:
        import logging
        logging.getLogger(__name__).exception("获取系统信息失败")
        return JSONResponse({
            "success": False,
            "error": "获取系统信息失败，请稍后重试",
            "timestamp": __import__('datetime').datetime.now().isoformat()
        }, status_code=500)


def get_system_info(db: Session) -> Dict[str, Any]:
    """
    收集系统信息
    
    Args:
        db: 数据库会话
        
    Returns:
        Dict: 包含所有系统信息的字典
    """
    info = {}
    
    # 操作系统信息
    info['os'] = {
        'name': platform.system(),
        'version': platform.release(),
        'architecture': platform.machine(),
        'platform': platform.platform(),
        'hostname': platform.node(),
        'processor': platform.processor() or "Unknown"
    }
    
    # Python信息
    # 说明：sys.executable 是当前进程真正使用的解释器，生产环境应为虚拟环境内的 Python；
    # 项目根目录按本文件位置推导，避免依赖启动目录。
    project_root = Path(__file__).resolve().parents[2]
    is_venv = sys.prefix != sys.base_prefix
    info['python'] = {
        'version': platform.python_version(),
        'implementation': platform.python_implementation(),
        'compiler': platform.python_compiler(),
        'executable': sys.executable,
        'prefix': sys.prefix,
        'base_prefix': sys.base_prefix,
        'is_venv': is_venv,
        # 虚拟环境路径，未启用时显示系统环境说明
        'virtualenv': sys.prefix if is_venv else "未使用虚拟环境",
        'project_root': str(project_root),
        'working_directory': os.getcwd(),
        'path': str(project_root),
    }
    
    # 框架版本信息
    info['frameworks'] = get_framework_versions()
    
    # 数据库信息
    info['database'] = get_database_info(db)
    
    # 媒体库信息
    info['media'] = get_media_info(db)
    
    # 系统资源信息
    info['resources'] = get_system_resources()
    
    # 磁盘空间信息
    info['disk'] = get_disk_info()
    
    # 网络信息
    info['network'] = get_network_info()
    
    return info


def get_framework_versions() -> Dict[str, str]:
    """获取框架和依赖库版本信息"""
    versions = {}
    
    try:
        import fastapi
        versions['FastAPI'] = fastapi.__version__
    except:
        versions['FastAPI'] = "Unknown"
    
    try:
        import sqlalchemy
        versions['SQLAlchemy'] = sqlalchemy.__version__
    except:
        versions['SQLAlchemy'] = "Unknown"
    
    try:
        import alembic
        versions['Alembic'] = alembic.__version__
    except:
        versions['Alembic'] = "Unknown"
    
    try:
        import pydantic
        versions['Pydantic'] = pydantic.__version__
    except:
        versions['Pydantic'] = "Unknown"
    
    try:
        import jinja2
        versions['Jinja2'] = jinja2.__version__
    except:
        versions['Jinja2'] = "Unknown"
    
    try:
        import uvicorn
        versions['Uvicorn'] = uvicorn.__version__
    except:
        versions['Uvicorn'] = "Unknown"
    
    try:
        import markdown
        versions['Markdown'] = markdown.__version__
    except:
        versions['Markdown'] = "Unknown"
    
    try:
        import PIL
        versions['Pillow'] = PIL.__version__
    except:
        versions['Pillow'] = "Unknown"
    
    return versions


def _describe_database_type(driver_name: str) -> str:
    driver = str(driver_name or "").split("+", 1)[0].strip().lower()
    type_names = {
        "sqlite": "SQLite",
        "postgresql": "PostgreSQL",
        "mysql": "MySQL/MariaDB",
        "mariadb": "MySQL/MariaDB",
    }
    if driver in type_names:
        return type_names[driver]
    return driver.upper() if driver else "未知"


def _get_database_version(db: Session, dialect_name: str) -> str:
    try:
        if dialect_name == "sqlite":
            value = db.execute(text("SELECT sqlite_version()")).scalar()
        else:
            value = db.execute(text("SELECT version()")).scalar()
        return str(value) if value else "未知"
    except Exception as exc:
        return f"无法获取：{exc}"


def _get_database_table_count(db: Session, dialect_name: str):
    try:
        if dialect_name == "sqlite":
            # 排除 SQLite 内部表（sqlite_sequence 等），只统计业务表。
            sql = text("SELECT count(*) FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
        elif dialect_name == "postgresql":
            sql = text(
                "SELECT count(*) FROM information_schema.tables "
                "WHERE table_schema = current_schema() AND table_type = 'BASE TABLE'"
            )
        elif dialect_name in {"mysql", "mariadb"}:
            sql = text(
                "SELECT count(*) FROM information_schema.tables "
                "WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE'"
            )
        else:
            return "未知"
        return int(db.execute(sql).scalar() or 0)
    except Exception as exc:
        return f"无法获取：{exc}"


def get_database_info(db: Session) -> Dict[str, Any]:
    """获取数据库信息。

    以当前会话实际绑定的引擎为准，而不是读取进程环境变量：
    生产环境的配置来自 .env 文件，进程环境里通常没有 DATABASE_URL，
    直接读环境变量会错误地显示成默认 SQLite 路径。
    """
    db_info = {}

    try:
        bind = db.get_bind()
        url = getattr(bind, "url", None)
        if url is None and hasattr(bind, "engine"):
            url = getattr(bind.engine, "url", None)

        dialect = getattr(bind, "dialect", None)
        dialect_name = str(getattr(dialect, "name", "") or "").lower()
        driver_name = str(getattr(url, "drivername", "") or "")
        if not dialect_name:
            dialect_name = driver_name.split("+", 1)[0].lower()

        db_info["type"] = _describe_database_type(driver_name or dialect_name)
        db_info["driver"] = driver_name or dialect_name or "未知"

        # 展示连接地址前必须隐藏密码，避免系统信息页泄露数据库凭据。
        try:
            db_info["url"] = url.render_as_string(hide_password=True)
        except Exception:
            db_info["url"] = "无法解析连接地址"

        if dialect_name == "sqlite":
            db_path = resolve_sqlite_database_path(bind)
            if not db_path:
                db_info["path"] = ":memory:（内存数据库）"
                db_info["size"] = "不适用"
                db_info["size_bytes"] = 0
            else:
                db_info["path"] = db_path
                if os.path.isfile(db_path):
                    size_bytes = os.path.getsize(db_path)
                    db_info["size"] = format_file_size(size_bytes)
                    db_info["size_bytes"] = size_bytes
                else:
                    db_info["size"] = "文件不存在"
                    db_info["size_bytes"] = 0

        db_info["version"] = _get_database_version(db, dialect_name)
        db_info["table_count"] = _get_database_table_count(db, dialect_name)
    except Exception as e:
        db_info["error"] = str(e)

    return db_info


def get_media_info(db: Session) -> Dict[str, Any]:
    """获取媒体库信息。

    统计口径以数据库记录为准，并使用聚合查询：
    旧的 get_all_media(db) 默认只返回最新 100 条，媒体超过 100 个后
    总数与总大小都会偏小，在正式部署环境中显示明显不正确。
    """
    media_info = {}

    try:
        total_files, total_size = db.execute(
            select(
                func.count(Media.id),
                func.coalesce(func.sum(Media.file_size), 0),
            )
        ).one()
        total_files = int(total_files or 0)
        total_size = int(total_size or 0)

        type_counts: Dict[str, int] = {}
        for file_type, count in db.execute(
            select(Media.file_type, func.count(Media.id)).group_by(Media.file_type)
        ).all():
            key = str(file_type or "").strip().lower()
            type_counts[key] = type_counts.get(key, 0) + int(count or 0)

        def count_by_prefix(prefix: str) -> int:
            return sum(value for key, value in type_counts.items() if key.startswith(prefix))

        image_count = count_by_prefix("image")
        video_count = count_by_prefix("video")
        audio_count = count_by_prefix("audio")

        media_info["total_files"] = total_files
        media_info["total_size"] = format_file_size(total_size)
        media_info["total_size_bytes"] = total_size
        media_info["image_count"] = image_count
        media_info["video_count"] = video_count
        media_info["audio_count"] = audio_count
        # 其余类型（文档、压缩包等）统一计入“其他文件”
        media_info["document_count"] = max(0, total_files - image_count - video_count - audio_count)

        # 使用应用真实配置的媒体目录，而不是进程环境变量里的默认值。
        media_dir_setting = str(getattr(settings, "MEDIA_UPLOAD_DIR", "") or "media_uploads").strip() or "media_uploads"
        media_dir = Path(os.path.abspath(os.path.expanduser(media_dir_setting)))
        media_info["directory"] = str(media_dir)
        media_info["directory_exists"] = media_dir.is_dir()

        if media_info["directory_exists"]:
            dir_size, dir_file_count = get_directory_stats(media_dir)
            media_info["directory_size"] = format_file_size(dir_size)
            media_info["directory_size_bytes"] = dir_size
            media_info["directory_file_count"] = dir_file_count
    except Exception as e:
        media_info["error"] = str(e)

    return media_info


def get_system_resources() -> Dict[str, Any]:
    """获取系统资源信息"""
    resources = {}
    
    try:
        # 部分虚拟化环境不支持读取频率，单独兜底，避免影响内存、交换分区信息展示。
        try:
            cpu_frequency = psutil.cpu_freq()
        except Exception:
            cpu_frequency = None

        # CPU信息
        resources['cpu'] = {
            'count': psutil.cpu_count() or 0,
            'count_logical': psutil.cpu_count(logical=True) or 0,
            'usage_percent': _cpu_usage_percent(),
            'frequency': cpu_frequency._asdict() if cpu_frequency else None
        }
        
        # 内存信息
        memory = psutil.virtual_memory()
        resources['memory'] = {
            'total': format_file_size(memory.total),
            'available': format_file_size(memory.available),
            'used': format_file_size(memory.used),
            'usage_percent': memory.percent,
            'total_bytes': memory.total,
            'available_bytes': memory.available,
            'used_bytes': memory.used
        }
        
        # 交换分区信息
        swap = psutil.swap_memory()
        resources['swap'] = {
            'total': format_file_size(swap.total),
            'used': format_file_size(swap.used),
            'free': format_file_size(swap.free),
            'usage_percent': swap.percent,
            'total_bytes': swap.total
        }

        # 本进程占用：全站内存问题的第一手证据，区分「进程真占」与「文件页缓存」
        resources['process'] = _process_memory_info()
        # 各缓存的条目数与预算，用于确认增长落在哪个缓存上
        resources['caches'] = _cache_footprints()
        resources['buffers'] = _traffic_buffer_stats()

    except Exception as e:
        resources['error'] = str(e)
    
    return resources


def _process_memory_info() -> Dict[str, Any]:
    """采集当前进程的 RSS、历史峰值与线程数。"""
    info: Dict[str, Any] = {}
    try:
        process = psutil.Process(os.getpid())
        rss_bytes = int(process.memory_info().rss)
        info['rss'] = format_file_size(rss_bytes)
        info['rss_bytes'] = rss_bytes
        info['threads'] = int(process.num_threads())
    except Exception as exc:
        info['error'] = str(exc)

    try:
        import resource

        peak = int(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss)
        # Linux 上 ru_maxrss 单位是 KiB，macOS 是字节
        peak_bytes = peak if sys.platform == "darwin" else peak * 1024
        info['peak_rss'] = format_file_size(peak_bytes)
        info['peak_rss_bytes'] = peak_bytes
    except Exception:
        pass
    return info


def _cache_footprints() -> list:
    """汇总进程内各缓存的占用；任一缓存取不到时跳过，不影响整页渲染。"""
    from ..core import public_list_cache, public_detail_cache
    from ..core.content_utils import render_cache_stats
    from ..api import rss as rss_api

    footprints: list = []

    def _record(name: str, loader) -> None:
        try:
            stats = dict(loader() or {})
        except Exception:
            return
        used = int(stats.get("chars", stats.get("bytes", 0)) or 0)
        budget = int(stats.get("max_chars", stats.get("budget_bytes", 0)) or 0)
        footprints.append({
            "name": name,
            "entries": int(stats.get("entries", 0) or 0),
            "used": format_file_size(used),
            "budget": format_file_size(budget) if budget else "-",
        })

    _record("列表页整页缓存", public_list_cache.cache_stats)
    _record("详情页整页缓存", public_detail_cache.cache_stats)
    _record("订阅源 XML 缓存", rss_api.cache_stats)
    _record("正文渲染缓存", render_cache_stats)
    return footprints


def _traffic_buffer_stats() -> Dict[str, Any]:
    """访问统计内存缓冲的条目数：这些结构有上限，用来说明它们不是泄漏源。"""
    try:
        from ..core.traffic_analytics import buffer_stats

        return buffer_stats()
    except Exception:
        return {}


def get_disk_info() -> Dict[str, Any]:
    """获取磁盘空间信息"""
    disk_info = {}
    
    try:
        # 获取当前工作目录的磁盘使用情况
        disk_usage = psutil.disk_usage('.')
        
        disk_info['current_drive'] = {
            'total': format_file_size(disk_usage.total),
            'used': format_file_size(disk_usage.used),
            'free': format_file_size(disk_usage.free),
            'usage_percent': (disk_usage.used / disk_usage.total) * 100 if disk_usage.total else 0,
            'total_bytes': disk_usage.total,
            'used_bytes': disk_usage.used,
            'free_bytes': disk_usage.free
        }
        
        # 获取所有磁盘分区
        partitions = psutil.disk_partitions()
        disk_info['partitions'] = []
        
        for partition in partitions:
            try:
                partition_usage = psutil.disk_usage(partition.mountpoint)
                disk_info['partitions'].append({
                    'device': partition.device,
                    'mountpoint': partition.mountpoint,
                    'fstype': partition.fstype,
                    'total': format_file_size(partition_usage.total),
                    'used': format_file_size(partition_usage.used),
                    'free': format_file_size(partition_usage.free),
                    'usage_percent': (partition_usage.used / partition_usage.total) * 100 if partition_usage.total else 0
                })
            except OSError as exc:
                # Linux 上部分伪文件系统会直接抛出 OSError，不能只处理 PermissionError。
                disk_info['partitions'].append({
                    'device': partition.device,
                    'mountpoint': partition.mountpoint,
                    'fstype': partition.fstype,
                    'error': '无权限访问' if isinstance(exc, PermissionError) else f'无法访问：{exc}'
                })
                
    except Exception as e:
        disk_info['error'] = str(e)
    
    return disk_info


def get_network_info() -> Dict[str, Any]:
    """获取网络信息"""
    network_info = {}
    
    try:
        # 获取网络接口信息
        network_info['interfaces'] = []
        
        for interface_name, addresses in psutil.net_if_addrs().items():
            interface_info = {
                'name': interface_name,
                'addresses': []
            }
            
            for addr in addresses:
                if addr.family.name in ['AF_INET', 'AF_INET6']:
                    interface_info['addresses'].append({
                        'family': addr.family.name,
                        'address': addr.address,
                        'netmask': addr.netmask,
                        'broadcast': addr.broadcast
                    })
            
            if interface_info['addresses']:
                network_info['interfaces'].append(interface_info)
        
        # 获取网络连接统计
        net_io = psutil.net_io_counters()
        if net_io:
            network_info['io_stats'] = {
                'bytes_sent': format_file_size(net_io.bytes_sent),
                'bytes_recv': format_file_size(net_io.bytes_recv),
                'packets_sent': net_io.packets_sent,
                'packets_recv': net_io.packets_recv
            }
    
    except Exception as e:
        network_info['error'] = str(e)
    
    return network_info


def format_file_size(size_bytes: int) -> str:
    """格式化文件大小显示"""
    if size_bytes <= 0:
        return "0 B"

    size_names = ["B", "KB", "MB", "GB", "TB", "PB"]
    i = int(math.floor(math.log(size_bytes, 1024)))
    i = min(i, len(size_names) - 1)
    p = math.pow(1024, i)
    s = round(size_bytes / p, 2)
    return f"{s} {size_names[i]}"


def get_directory_stats(directory: str) -> tuple[int, int]:
    """获取目录总大小（字节）与文件数量。

    用 os.scandir 迭代：Windows 下 DirEntry 复用目录枚举已有的元数据，
    不必对每个文件再发一次 stat 系统调用。口径与 os.walk 保持一致：
    不递归符号链接目录，符号链接文件按目标大小计入。
    """
    total_size = 0
    file_count = 0
    pending = [directory]
    while pending:
        current = pending.pop()
        try:
            with os.scandir(current) as entries:
                for entry in entries:
                    try:
                        if entry.is_dir():
                            if entry.is_symlink():
                                continue
                            pending.append(entry.path)
                        else:
                            total_size += entry.stat().st_size
                            file_count += 1
                    except (OSError, FileNotFoundError):
                        pass
        except (OSError, FileNotFoundError):
            pass
    return total_size, file_count
