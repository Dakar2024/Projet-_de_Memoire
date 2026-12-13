from typing import Annotated
from uuid import UUID

from litestar import Controller, Request, delete, get, patch, post
from litestar.di import NamedDependency, Provide
from litestar.params import FromPath, JSONBody, PathParameter, QueryParameter
from litestar.status_codes import HTTP_200_OK, HTTP_204_NO_CONTENT

from core.exceptions import ValidationError
from core.guards import admin_guard, provide_current_user
from features.admin.schemas import (
    DOMAIN_PATTERN,
    ActivityPage,
    AdminAnalytics,
    AdminDashboard,
    AuditPage,
    DomainAccounts,
    DomainSuspension,
    MailboxKind,
    SettingsPatch,
    SettingsResponse,
    UserDetail,
    UserPage,
    UserUpdate,
)
from features.admin.service import AccessRequestService, AdminService
from features.auth import controller as auth_controller
from features.auth.helpers import user_to_response
from features.auth.schemas import AccessRequestResponse, RejectRequest, UserResponse
from features.auth.status import AccountStatus
from features.auth.tables import User


def provide_access_requests() -> AccessRequestService:
    return AccessRequestService(auth=auth_controller.provide_auth_service(), mailer=auth_controller.mailer_factory())


def provide_admin_service() -> AdminService:
    return AdminService(auth=auth_controller.provide_auth_service())


class AdminController(Controller):
    path = "/admin"
    tags = ["Admin"]
    guards = [admin_guard]
    dependencies = {
        "admin": Provide(provide_admin_service, sync_to_thread=False),
        "current_user": Provide(provide_current_user),
    }

    @get("/dashboard")
    async def dashboard(
        self,
        admin: NamedDependency[AdminService],
        days: Annotated[int, QueryParameter(ge=1, le=365)] = 30,
    ) -> AdminDashboard:
        return await admin.dashboard(days)

    @get("/users")
    async def list_users(
        self,
        request: Request,
        admin: NamedDependency[AdminService],
        status: Annotated[str | None, QueryParameter(max_length=32)] = None,
        limit: Annotated[int, QueryParameter(ge=1, le=100)] = 50,
        offset: Annotated[int, QueryParameter(ge=0)] = 0,
        mailbox: MailboxKind | None = None,
    ) -> UserPage:
        query = request.query_params.get("query")
        if query is not None and len(query) > 200:
            raise ValidationError("query must be at most 200 characters")
        return await admin.list_users(query, status, limit, offset, mailbox)

    @get("/domains/{domain:str}/accounts")
    async def domain_accounts(
        self,
        domain: Annotated[str, PathParameter(pattern=DOMAIN_PATTERN, max_length=255)],
        admin: NamedDependency[AdminService],
    ) -> DomainAccounts:
        return await admin.domain_accounts(domain)

    @post("/domains/{domain:str}/suspend", status_code=HTTP_200_OK)
    async def suspend_domain(
        self,
        domain: Annotated[str, PathParameter(pattern=DOMAIN_PATTERN, max_length=255)],
        current_user: NamedDependency[User],
        admin: NamedDependency[AdminService],
    ) -> DomainSuspension:
        return await admin.suspend_domain(current_user, domain)

    @get("/users/{user_id:uuid}")
    async def get_user(self, user_id: FromPath[UUID], admin: NamedDependency[AdminService]) -> UserDetail:
        return await admin.get_user(user_id)

    @patch("/users/{user_id:uuid}")
    async def update_user(
        self,
        user_id: FromPath[UUID],
        data: JSONBody[UserUpdate],
        current_user: NamedDependency[User],
        admin: NamedDependency[AdminService],
    ) -> UserDetail:
        return await admin.update_user(current_user, user_id, data)

    @post("/users/{user_id:uuid}/suspend", status_code=HTTP_200_OK)
    async def suspend_user(
        self,
        user_id: FromPath[UUID],
        current_user: NamedDependency[User],
        admin: NamedDependency[AdminService],
    ) -> UserDetail:
        return await admin.set_status(current_user, user_id, AccountStatus.SUSPENDED)

    @post("/users/{user_id:uuid}/activate", status_code=HTTP_200_OK)
    async def activate_user(
        self,
        user_id: FromPath[UUID],
        current_user: NamedDependency[User],
        admin: NamedDependency[AdminService],
    ) -> UserDetail:
        return await admin.set_status(current_user, user_id, AccountStatus.ACTIVE)

    @delete("/users/{user_id:uuid}", status_code=HTTP_204_NO_CONTENT)
    async def delete_user(
        self,
        user_id: FromPath[UUID],
        current_user: NamedDependency[User],
        admin: NamedDependency[AdminService],
    ) -> None:
        await admin.delete_user(current_user, user_id)

    @get("/activity")
    async def activity(
        self,
        admin: NamedDependency[AdminService],
        days: Annotated[int, QueryParameter(ge=1, le=365)] = 30,
    ) -> ActivityPage:
        return await admin.activity(days)

    @get("/analytics")
    async def analytics(
        self,
        admin: NamedDependency[AdminService],
        days: Annotated[int, QueryParameter(ge=1, le=365)] = 30,
    ) -> AdminAnalytics:
        return await admin.analytics(days)

    @get("/audit")
    async def audit_log(
        self,
        admin: NamedDependency[AdminService],
        limit: Annotated[int, QueryParameter(ge=1, le=100)] = 50,
        offset: Annotated[int, QueryParameter(ge=0)] = 0,
        target: UUID | None = None,
    ) -> AuditPage:
        return await admin.list_audit(limit, offset, target)

    @get("/settings")
    async def get_settings(self, admin: NamedDependency[AdminService]) -> SettingsResponse:
        return await admin.get_settings()

    @patch("/settings")
    async def update_settings(
        self,
        data: JSONBody[SettingsPatch],
        current_user: NamedDependency[User],
        admin: NamedDependency[AdminService],
    ) -> SettingsResponse:
        return await admin.update_settings(current_user, data)


class AccessRequestController(Controller):
    path = "/admin/requests"
    tags = ["Admin"]
    guards = [admin_guard]
    dependencies = {
        "access_requests": Provide(provide_access_requests, sync_to_thread=False),
        "current_user": Provide(provide_current_user),
    }

    @get("/")
    async def list_requests(
        self, access_requests: NamedDependency[AccessRequestService]
    ) -> list[AccessRequestResponse]:
        return [AccessRequestResponse.model_validate(u.to_dict()) for u in await access_requests.pending()]

    @post("/{user_id:uuid}/approve", status_code=HTTP_200_OK)
    async def approve(
        self,
        user_id: FromPath[UUID],
        current_user: NamedDependency[User],
        access_requests: NamedDependency[AccessRequestService],
    ) -> UserResponse:
        return user_to_response(await access_requests.approve(current_user, user_id))

    @post("/{user_id:uuid}/reject", status_code=HTTP_200_OK)
    async def reject(
        self,
        user_id: FromPath[UUID],
        data: JSONBody[RejectRequest],
        current_user: NamedDependency[User],
        access_requests: NamedDependency[AccessRequestService],
    ) -> UserResponse:
        return user_to_response(await access_requests.reject(current_user, user_id, data.reason))
