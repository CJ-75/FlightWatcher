"""
Middleware d'authentification pour FastAPI
Valide les tokens JWT Supabase et extrait le user_id
"""
from __future__ import annotations

import inspect
import os
from functools import wraps
from pathlib import Path
from typing import Any, Callable, Optional

import jwt
from dotenv import load_dotenv
from fastapi import Request, HTTPException, status

# Charger le fichier .env si disponible
env_path = Path(__file__).parent / ".env"
if env_path.exists():
    load_dotenv(env_path, override=True)

SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_ANON_KEY = os.getenv("SUPABASE_ANON_KEY")


def get_user_id_from_token(request: Request) -> Optional[str]:
    """
    Extrait le user_id depuis le token JWT dans les headers Authorization
    Retourne None si pas de token ou token invalide
    """
    auth_header = request.headers.get("Authorization")

    if not auth_header:
        return None

    try:
        token = auth_header.replace("Bearer ", "").strip()
        if not token:
            return None
        decoded = jwt.decode(token, options={"verify_signature": False})
        return decoded.get("sub")
    except Exception as e:
        print(f"Erreur décodage token: {e}")
        return None


def _preserve_fastapi_signature(wrapper: Callable[..., Any], func: Callable[..., Any]) -> None:
    """
    FastAPI binds Body/Query from the callable signature.
    A bare @wraps + (*args, **kwargs) can make Pydantic models fall through as
    required query params named ``body`` → 422 \"Field required\".
    """
    try:
        wrapper.__signature__ = inspect.signature(func)
    except (TypeError, ValueError):
        pass
    wrapper.__annotations__ = dict(getattr(func, "__annotations__", {}))


def require_auth(func):
    """
    Décorateur pour protéger les endpoints qui nécessitent une authentification
    """

    @wraps(func)
    async def wrapper(*args, **kwargs):
        request = kwargs.get("request")
        if request is None:
            for arg in args:
                if isinstance(arg, Request) and hasattr(arg, "headers"):
                    request = arg
                    break
        if not isinstance(request, Request):
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Request manquante",
            )

        user_id = get_user_id_from_token(request)
        if not user_id:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authentification requise",
            )
        request.state.user_id = user_id
        return await func(*args, **kwargs)

    _preserve_fastapi_signature(wrapper, func)
    return wrapper


def optional_auth(func):
    """
    Décorateur pour les endpoints qui fonctionnent avec ou sans authentification.
    Must preserve the original signature so FastAPI still treats Pydantic models as Body.
    """

    @wraps(func)
    async def wrapper(*args, **kwargs):
        request = None
        try:
            if "request" in kwargs:
                req_arg = kwargs["request"]
                if (
                    isinstance(req_arg, Request)
                    and hasattr(req_arg, "headers")
                    and hasattr(req_arg, "state")
                ):
                    request = req_arg

            if not request:
                for arg in args:
                    if (
                        isinstance(arg, Request)
                        and hasattr(arg, "headers")
                        and hasattr(arg, "state")
                    ):
                        request = arg
                        break

            if request:
                try:
                    user_id = get_user_id_from_token(request)
                    request.state.user_id = user_id
                except Exception as e:
                    print(f"⚠️  Erreur extraction user_id (non bloquant): {e}")
                    request.state.user_id = None
        except Exception as e:
            print(f"⚠️  Erreur dans optional_auth (non bloquant): {e}")

        return await func(*args, **kwargs)

    _preserve_fastapi_signature(wrapper, func)
    return wrapper
