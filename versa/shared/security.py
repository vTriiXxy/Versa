"""
Seguridad ligera opcional mediante PIN/Clave para despliegues en servidor casero o VPS.
En modo local sin `VERSA_PIN`, permite acceso directo con cero fricción.
"""
import hashlib
import hmac
import secrets
from fastapi import HTTPException, Request, status

from versa.config import VersaConfig

SESSION_COOKIE_NAME = "versa_session"
TOKEN_HEADER_NAME = "X-Versa-Token"


class PinGuard:
    """Validador stateless de PIN y tokens de sesión firmados con HMAC-SHA256."""

    def __init__(self, config: VersaConfig):
        self._config = config
        self._secret_salt = secrets.token_bytes(32)

    @property
    def enabled(self) -> bool:
        return self._config.auth_enabled

    def verify_pin(self, candidate_pin: str) -> bool:
        """Compara en tiempo constante el PIN enviado frente al configurado."""
        if not self.enabled or not self._config.pin:
            return True
        return hmac.compare_digest(candidate_pin.strip(), self._config.pin.strip())

    def issue_token(self) -> str:
        """Emite un token HMAC derivado del PIN activo y la semilla de arranque."""
        raw_pin = (self._config.pin or "").encode("utf-8")
        return hmac.new(self._secret_salt, raw_pin, hashlib.sha256).hexdigest()

    def is_request_authenticated(self, request: Request) -> bool:
        """Verifica si la petición HTTP porta un token válido en cabecera, cookie o query."""
        if not self.enabled:
            return True

        expected = self.issue_token()
        candidates = (
            request.headers.get(TOKEN_HEADER_NAME, "").strip(),
            request.cookies.get(SESSION_COOKIE_NAME, "").strip(),
            request.query_params.get("token", "").strip(),
        )
        return any(cand and hmac.compare_digest(cand, expected) for cand in candidates)

    def require_auth(self, request: Request) -> None:
        """Lanza HTTP 401 si la protección por PIN está activa y la petición no está autenticada."""
        if not self.is_request_authenticated(request):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Acceso bloqueado por PIN. Desbloquea Versa para continuar.",
            )
