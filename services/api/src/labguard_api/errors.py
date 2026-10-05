"""Contract-shaped API errors: {"error": {"code": ..., "message": ...}}."""

from fastapi import Request
from fastapi.responses import JSONResponse


class ApiError(Exception):
    def __init__(self, code: str, message: str, status: int) -> None:
        self.code = code
        self.message = message
        self.status = status
        super().__init__(message)


async def api_error_handler(_request: Request, exc: ApiError) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status, content={"error": {"code": exc.code, "message": exc.message}}
    )


def unauthenticated() -> ApiError:
    # Same response for bad credentials, missing/expired sessions, and
    # inactive accounts: callers learn nothing about which check failed.
    return ApiError("UNAUTHENTICATED", "Authentication is required.", 401)


def forbidden(message: str = "You do not have permission for this action.") -> ApiError:
    return ApiError("FORBIDDEN", message, 403)


def lab_not_found() -> ApiError:
    # Used for every lab a caller may not see (missing, inactive, or simply
    # not a member) so membership cannot be probed.
    return ApiError("LAB_NOT_FOUND", "The requested lab was not found.", 404)


def device_not_found() -> ApiError:
    # Same masking rule as labs: missing, inactive-lab, or simply
    # not visible to the caller all read as "not found".
    return ApiError("DEVICE_NOT_FOUND", "The requested device was not found.", 404)


def alert_rule_not_found() -> ApiError:
    # Same masking rule as labs/devices: missing or simply not visible to
    # the caller all read as "not found".
    return ApiError(
        "ALERT_RULE_NOT_FOUND", "The requested alert rule was not found.", 404
    )


def alert_not_found() -> ApiError:
    return ApiError("ALERT_NOT_FOUND", "The requested alert was not found.", 404)


def incident_not_found() -> ApiError:
    return ApiError("INCIDENT_NOT_FOUND", "The requested incident was not found.", 404)


def rule_device_mismatch() -> ApiError:
    return ApiError(
        "RULE_DEVICE_MISMATCH",
        "The device does not belong to the rule's lab.",
        422,
    )


def invalid_threshold(message: str = "Threshold is out of range for this metric.") -> ApiError:
    return ApiError("INVALID_THRESHOLD", message, 422)


def invalid_filter(message: str = "Query filter value is not valid.") -> ApiError:
    return ApiError("INVALID_FILTER", message, 422)


def invalid_consecutive_samples(
    message: str = "Presence rules evaluate a single heartbeat age.",
) -> ApiError:
    return ApiError("INVALID_CONSECUTIVE_SAMPLES", message, 422)


def invalid_transition(message: str = "This state transition is not allowed.") -> ApiError:
    return ApiError("INVALID_STATE_TRANSITION", message, 409)


def already_attached() -> ApiError:
    return ApiError(
        "ALERT_ALREADY_ATTACHED",
        "This alert is already attached to the incident.",
        409,
    )


def device_unauthenticated() -> ApiError:
    # Uniform response for every device-credential failure (unknown,
    # revoked, expired, or bound to a disabled device/lab): callers
    # learn nothing about which check failed.
    return ApiError("UNAUTHENTICATED", "Invalid or revoked device credential.", 401)
