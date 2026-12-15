import io
import zipfile
from types import SimpleNamespace

import anyio
import pytest
from fastapi import HTTPException, UploadFile
from fastapi.testclient import TestClient

from rewrz import main as main_module
from rewrz.api import data_import_export as data_api
from rewrz.api import media as media_api
from rewrz.core.config import settings
from rewrz.core.security import get_current_user
from rewrz.core.session_middleware import RequestAwareSessionMiddleware


def _set_installation_complete(monkeypatch, value: bool) -> None:
    monkeypatch.setattr(
        type(main_module.settings),
        "installation_complete",
        property(lambda self: value),
    )


def _override_login_user() -> SimpleNamespace:
    return SimpleNamespace(id=1, username="tester", email="tester@example.com", role="super_admin")


def test_categories_create_requires_login(monkeypatch):
    _set_installation_complete(monkeypatch, True)
    client = TestClient(main_module.app)
    admin_prefix = settings.ADMIN_PATH.rstrip("/")
    response = client.post(f"{admin_prefix}/api/v1/categories/", data={"name": "分类A"})
    assert response.status_code == 401
    assert response.headers.get("content-type", "").startswith("application/json")


def test_categories_create_requires_csrf_header_when_logged_in(monkeypatch):
    _set_installation_complete(monkeypatch, True)
    main_module.app.dependency_overrides[get_current_user] = _override_login_user
    client = TestClient(main_module.app)
    admin_prefix = settings.ADMIN_PATH.rstrip("/")
    try:
        response = client.post(f"{admin_prefix}/api/v1/categories/", data={"name": "分类A"})
        assert response.status_code == 422
    finally:
        main_module.app.dependency_overrides.clear()


def test_admin_html_requires_login_redirects_to_login_page(monkeypatch):
    _set_installation_complete(monkeypatch, True)
    client = TestClient(main_module.app)
    admin_prefix = settings.ADMIN_PATH.rstrip("/")
    response = client.get(f"{admin_prefix}/dashboard", follow_redirects=False)
    assert response.status_code == 303
    assert response.headers["location"] == f"{admin_prefix}/login"


def test_tags_create_requires_csrf_header_when_logged_in(monkeypatch):
    _set_installation_complete(monkeypatch, True)
    main_module.app.dependency_overrides[get_current_user] = _override_login_user
    client = TestClient(main_module.app)
    admin_prefix = settings.ADMIN_PATH.rstrip("/")
    try:
        response = client.post(f"{admin_prefix}/api/v1/tags/", data={"name": "标签A"})
        assert response.status_code == 422
    finally:
        main_module.app.dependency_overrides.clear()


def test_effects_public_holidays_save_requires_csrf_header_when_logged_in(monkeypatch):
    _set_installation_complete(monkeypatch, True)
    main_module.app.dependency_overrides[get_current_user] = _override_login_user
    client = TestClient(main_module.app)
    admin_prefix = settings.ADMIN_PATH.rstrip("/")
    if not main_module.ADMIN_ROUTES_REGISTERED:
        main_module.register_admin_routes()
        main_module.ADMIN_ROUTES_REGISTERED = True
    try:
        response = client.post(f"{admin_prefix}/api/v1/effects/public-holidays/save", json={"year": 2026, "holidays": []})
        assert response.status_code == 422
    finally:
        main_module.app.dependency_overrides.clear()


def test_import_options_requires_csrf_header_when_logged_in(monkeypatch):
    _set_installation_complete(monkeypatch, True)
    main_module.app.dependency_overrides[get_current_user] = _override_login_user
    client = TestClient(main_module.app)
    admin_prefix = settings.ADMIN_PATH.rstrip("/")
    try:
        response = client.post(f"{admin_prefix}/api/v1/import/wordpress/options", json={})
        assert response.status_code == 422
    finally:
        main_module.app.dependency_overrides.clear()


def test_installer_initialize_database_requires_csrf_form_field(monkeypatch):
    _set_installation_complete(monkeypatch, False)
    client = TestClient(main_module.app)
    response = client.post("/installer/initialize-database", data={"database_path": "./data/test.db"})
    assert response.status_code == 422


def test_extract_backup_zip_safely_rejects_path_traversal(tmp_path):
    zip_path = tmp_path / "path_traversal.zip"
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zip_handle:
        zip_handle.writestr("../evil.txt", "x")

    with pytest.raises(HTTPException) as exc_info:
        data_api._extract_backup_zip_safely(str(zip_path), str(tmp_path / "extract"))

    assert exc_info.value.status_code == 400
    assert "非法路径" in str(exc_info.value.detail) or "越界路径" in str(exc_info.value.detail)


def test_extract_backup_zip_safely_rejects_abnormal_compression_ratio(tmp_path):
    zip_path = tmp_path / "high_ratio.zip"
    large_repeated_content = b"a" * (2 * 1024 * 1024)
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zip_handle:
        zip_handle.writestr("data/payload.txt", large_repeated_content)

    with pytest.raises(HTTPException) as exc_info:
        data_api._extract_backup_zip_safely(str(zip_path), str(tmp_path / "extract"))

    assert exc_info.value.status_code == 400
    assert "压缩比异常" in str(exc_info.value.detail)


def test_media_upload_stream_rejects_oversized_file(tmp_path):
    async def _run() -> None:
        target = tmp_path / "oversized.bin"
        upload = UploadFile(filename="oversized.bin", file=io.BytesIO(b"a" * 32))
        with pytest.raises(HTTPException) as exc_info:
            await media_api._write_upload_stream_to_file(upload, target, max_size=16)
        assert exc_info.value.status_code == 400
        assert target.exists() is True
        assert target.stat().st_size == 0

    anyio.run(_run)


def _build_session_test_app() -> RequestAwareSessionMiddleware:
    """构造一个会写会话的最小 ASGI 应用，外包一层被测中间件。"""

    async def app(scope, receive, send):
        session = scope["session"]
        seen = session.get("marker") == "1"
        session["marker"] = "1"
        body = b"seen" if seen else b"fresh"
        await send(
            {
                "type": "http.response.start",
                "status": 200,
                "headers": [(b"content-type", b"text/plain")],
            }
        )
        await send({"type": "http.response.body", "body": body})

    return RequestAwareSessionMiddleware(app, secret_key="test-secret-key")


def test_session_cookie_gets_secure_when_forwarded_proto_https(monkeypatch):
    # 仅可信代理转发的 X-Forwarded-Proto 会被采信
    monkeypatch.setattr("rewrz.core.admin_security._is_trusted_proxy", lambda _host: True)
    client = TestClient(_build_session_test_app())
    response = client.get("/", headers={"X-Forwarded-Proto": "https"})
    assert response.status_code == 200
    assert "secure" in response.headers["set-cookie"].lower()


def test_session_cookie_ignores_untrusted_forwarded_proto(monkeypatch):
    monkeypatch.setattr("rewrz.core.admin_security._is_trusted_proxy", lambda _host: False)
    client = TestClient(_build_session_test_app())
    response = client.get("/", headers={"X-Forwarded-Proto": "https"})
    assert response.status_code == 200
    assert "secure" not in response.headers["set-cookie"].lower()


def test_session_cookie_without_secure_on_plain_http():
    client = TestClient(_build_session_test_app())
    response = client.get("/")
    assert response.status_code == 200
    assert "secure" not in response.headers["set-cookie"].lower()


def test_session_cookie_secure_when_request_scheme_is_https():
    client = TestClient(_build_session_test_app(), base_url="https://testserver")
    response = client.get("/")
    assert "secure" in response.headers["set-cookie"].lower()


def test_session_cookie_secure_forced_by_cookie_secure_setting(monkeypatch):
    monkeypatch.setattr(settings, "COOKIE_SECURE", True)
    client = TestClient(_build_session_test_app())
    response = client.get("/")
    assert "secure" in response.headers["set-cookie"].lower()


def test_session_roundtrip_still_works_through_middleware():
    client = TestClient(_build_session_test_app())
    first = client.get("/")
    assert first.text == "fresh"
    assert "session=" in first.headers["set-cookie"]
    second = client.get("/")
    assert second.text == "seen"


def test_main_app_registers_request_aware_session_middleware():
    registered = {middleware.cls for middleware in main_module.app.user_middleware}
    assert RequestAwareSessionMiddleware in registered
