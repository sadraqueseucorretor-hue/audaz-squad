"""Portas de persistência (catálogo, config, usuários, credencial do BV).

Como as demais portas, são definidas pelo domínio e implementadas pela
infraestrutura (aqui, Postgres via SQLAlchemy).
"""
from __future__ import annotations

from abc import ABC, abstractmethod
from collections.abc import Sequence

from .catalogo import ConfigSite, EmpreendimentoCatalogo, RegistroAuditoria
from .conta import CredencialArmazenada, UsuarioAdmin
from .planos import PlanoCompartilhado


class RepositorioUsuarios(ABC):
    @abstractmethod
    async def por_email(self, email: str) -> UsuarioAdmin | None: ...

    @abstractmethod
    async def por_id(self, id: int) -> UsuarioAdmin | None: ...

    @abstractmethod
    async def listar(self) -> Sequence[UsuarioAdmin]: ...

    @abstractmethod
    async def criar(self, usuario: UsuarioAdmin) -> UsuarioAdmin: ...

    @abstractmethod
    async def excluir(self, id: int) -> None: ...

    @abstractmethod
    async def existe_algum(self) -> bool: ...

    @abstractmethod
    async def contar(self) -> int: ...


class RepositorioCatalogo(ABC):
    @abstractmethod
    async def listar(self) -> Sequence[EmpreendimentoCatalogo]: ...

    @abstractmethod
    async def por_slug(self, slug: str) -> EmpreendimentoCatalogo | None: ...

    @abstractmethod
    async def salvar(self, item: EmpreendimentoCatalogo) -> EmpreendimentoCatalogo: ...

    @abstractmethod
    async def excluir(self, slug: str) -> None: ...

    @abstractmethod
    async def reordenar(self, slugs_em_ordem: Sequence[str]) -> None: ...


class RepositorioConfig(ABC):
    @abstractmethod
    async def obter_site(self) -> ConfigSite: ...

    @abstractmethod
    async def salvar_site(self, config: ConfigSite) -> ConfigSite: ...

    @abstractmethod
    async def registrar_auditoria(self, registro: RegistroAuditoria) -> None: ...

    @abstractmethod
    async def listar_auditoria(self, limite: int = 100) -> Sequence[RegistroAuditoria]: ...


class RepositorioPlanos(ABC):
    @abstractmethod
    async def por_token(self, token: str) -> PlanoCompartilhado | None: ...

    @abstractmethod
    async def da_cadeia(self, raiz: str) -> Sequence[PlanoCompartilhado]: ...

    @abstractmethod
    async def criar(self, plano: PlanoCompartilhado) -> PlanoCompartilhado: ...

    @abstractmethod
    async def revogar(self, token: str) -> bool: ...

    @abstractmethod
    async def recentes(self, limite: int = 100) -> Sequence[PlanoCompartilhado]: ...


class RepositorioCredencialBoraVender(ABC):
    @abstractmethod
    async def obter(self) -> CredencialArmazenada | None: ...

    @abstractmethod
    async def salvar(self, credencial: CredencialArmazenada) -> CredencialArmazenada: ...
