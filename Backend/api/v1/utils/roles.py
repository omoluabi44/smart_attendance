#!/usr/bin/env python3
"""Role-based access control decorators for the API"""
from functools import wraps
from flask import jsonify, make_response
from flask_jwt_extended import get_jwt, get_jwt_identity, jwt_required
from models import storage
from models.user import User
from models.lecturer_session import LecturerSession


def _token_role():
    """Best-effort read of the `role` claim from the current JWT, if any."""
    try:
        return (get_jwt() or {}).get('role')
    except Exception:
        return None


def role_required(*allowed_roles):
    """
    Decorator that checks if the authenticated user has one of the allowed roles.
    Must be used AFTER @jwt_required().

    Role is resolved from the local user record when present (legacy/local
    mode), otherwise from the JWT `role` claim (CoursePass identity mode, where
    FacePass does not keep a shadow user row).

    Usage:
        @jwt_required()
        @role_required('admin')
        def admin_only_route():
            ...
        
        @jwt_required()
        @role_required('lecturer')
        def lecturer_or_admin_route():
            ...
    """
    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            user_id = get_jwt_identity()
            user = storage.get_id(User, user_id)
            role = (user.role if user else None) or _token_role()
            if not role:
                return make_response(jsonify({"error": "User not found"}), 404)
            if role not in allowed_roles:
                return make_response(jsonify({
                    "error": f"Access denied. Required role: {' or '.join(allowed_roles)}"
                }), 403)
            return fn(*args, **kwargs)
        return wrapper
    return decorator


def user_can_access_session(user_id, session_id, role=None) -> bool:
    """
    Return True if `user_id` is an admin, or is a lecturer explicitly
    assigned to `session_id` via a LecturerSession link.

    Role is taken from the `role` argument, then the local user record, then
    the JWT `role` claim (so CoursePass-issued tokens work without a shadow row).
    """
    if not session_id:
        return False
    user = storage.get_id(User, user_id) if user_id else None
    effective_role = role or (user.role if user else None) or _token_role()
    if effective_role == 'admin':
        return True
    if not user_id:
        return False
    assigned = storage._DBStorage__session.query(LecturerSession).filter_by(
        session_id=session_id, lecturer_id=user_id
    ).first()
    return assigned is not None


def session_access_required(fn):
    """
    Decorator that enforces object-level authorization for a session.

    The wrapped view MUST receive the target session id as the `session_id`
    keyword/route argument. Only an admin, or a lecturer assigned to that
    session (LecturerSession link), may proceed.

    Must be used AFTER @jwt_required() (and, where applicable,
    after @role_required(...)):

        @jwt_required()
        @role_required('lecturer', 'admin')
        @session_access_required
        def dashboard(session_id):
            ...
    """
    @wraps(fn)
    def wrapper(*args, **kwargs):
        session_id = kwargs.get('session_id')
        user_id = get_jwt_identity()
        if not user_can_access_session(user_id, session_id):
            return make_response(jsonify({
                "error": "You are not assigned to this session"
            }), 403)
        return fn(*args, **kwargs)
    return wrapper


def admin_required():
    """Shortcut decorator: requires admin role"""
    return role_required('admin')


def lecturer_required():
    """Shortcut decorator: requires lecturer or admin role"""
    return role_required('lecturer', 'admin')
