"""Implementações Postgres das portas de persistência.

Cada repositório recebe uma AsyncSession e converte entre modelos ORM e
entidades de domínio. O domínio nunca vê SQLAlchemy.
"""
from __future__ import annotations

from collections.abc import Sequence

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ...domain.catalogo import ConfigSite, EmpreendimentoCatalogo, RegistroAuditoria
from ...domain.conta import CredencialArmazenada, UsuarioAdmin
from ...domain.planos import PlanoCompartilhado
from ...domain.repositorios_dados import (
    RepositorioCatalogo,
    RepositorioConfig,
    RepositorioCredencialBoraVender,
    RepositorioPlanos,
    RepositorioUsuarios,
)
from .models import (
    AuditoriaConfigModel,
    PlanoCompartilhadoModel,
    ConfigModel,
    CredencialBoraVenderModel,
    EmpreendimentoCatalogoModel,
    UsuarioModel,
)

CHAVE_SITE = "site"
ID_CREDENCIAL = 1


class RepositorioUsuariosDB(RepositorioUsuarios):
    def __init__(self, sessao: AsyncSession) -> None:
        self._s = sessao

    async def por_email(self, email: str) -> UsuarioAdmin | None:
        obj = await self._s.scalar(
            select(UsuarioModel).where(UsuarioModel.email == email.lower().strip())
        )
        return _para_usuario(obj) if obj else None

    async def por_id(self, id: int) -> UsuarioAdmin | None:
        obj = await self._s.get(UsuarioModel, id)
        return _para_usuario(obj) if obj else None

    async def listar(self) -> Sequence[UsuarioAdmin]:
        objs = await self._s.scalars(
            select(UsuarioModel).order_by(UsuarioModel.criado_em, UsuarioModel.id)
        )
        return [_para_usuario(o) for o in objs]

    async def criar(self, usuario: UsuarioAdmin) -> UsuarioAdmin:
        obj = UsuarioModel(
            email=usuario.email.lower().strip(),
            nome=usuario.nome,
            senha_hash=usuario.senha_hash,
            ativo=usuario.ativo,
        )
        self._s.add(obj)
        await self._s.flush()
        return _para_usuario(obj)

    async def excluir(self, id: int) -> None:
        obj = await self._s.get(UsuarioModel, id)
        if obj is not None:
            await self._s.delete(obj)

    async def existe_algum(self) -> bool:
        return (await self._s.scalar(select(UsuarioModel.id).limit(1))) is not None

    async def contar(self) -> int:
        total = await self._s.scalar(select(func.count()).select_from(UsuarioModel))
        return int(total or 0)


class RepositorioCatalogoDB(RepositorioCatalogo):
    def __init__(self, sessao: AsyncSession) -> None:
        self._s = sessao

    async def listar(self) -> Sequence[EmpreendimentoCatalogo]:
        objs = await self._s.scalars(
            select(EmpreendimentoCatalogoModel).order_by(
                EmpreendimentoCatalogoModel.ordem.is_(None),
                EmpreendimentoCatalogoModel.ordem,
                EmpreendimentoCatalogoModel.slug,
            )
        )
        return [_para_catalogo(o) for o in objs]

    async def por_slug(self, slug: str) -> EmpreendimentoCatalogo | None:
        obj = await self._s.get(EmpreendimentoCatalogoModel, slug)
        return _para_catalogo(obj) if obj else None

    async def salvar(self, item: EmpreendimentoCatalogo) -> EmpreendimentoCatalogo:
        obj = await self._s.get(EmpreendimentoCatalogoModel, item.slug)
        if obj is None:
            obj = EmpreendimentoCatalogoModel(slug=item.slug)
            self._s.add(obj)
        obj.documento = item.documento
        obj.bv_id = item.bv_id
        if item.ordem is not None:
            obj.ordem = item.ordem
        await self._s.flush()
        return _para_catalogo(obj)

    async def excluir(self, slug: str) -> None:
        obj = await self._s.get(EmpreendimentoCatalogoModel, slug)
        if obj is not None:
            await self._s.delete(obj)

    async def reordenar(self, slugs_em_ordem: Sequence[str]) -> None:
        for posicao, slug in enumerate(slugs_em_ordem):
            obj = await self._s.get(EmpreendimentoCatalogoModel, slug)
            if obj is not None:
                obj.ordem = posicao


class RepositorioConfigDB(RepositorioConfig):
    def __init__(self, sessao: AsyncSession) -> None:
        self._s = sessao

    async def obter_site(self) -> ConfigSite:
        obj = await self._s.get(ConfigModel, CHAVE_SITE)
        return ConfigSite(dados=dict(obj.dados) if obj else {})

    async def salvar_site(self, config: ConfigSite) -> ConfigSite:
        obj = await self._s.get(ConfigModel, CHAVE_SITE)
        if obj is None:
            obj = ConfigModel(chave=CHAVE_SITE, dados={})
            self._s.add(obj)
        # merge raso, como o setDoc(..., { merge: true }) do Firestore
        obj.dados = {**obj.dados, **config.dados}
        await self._s.flush()
        return ConfigSite(dados=dict(obj.dados))

    async def registrar_auditoria(self, registro: RegistroAuditoria) -> None:
        self._s.add(AuditoriaConfigModel(
            usuario=registro.usuario, chaves=list(registro.chaves),
            antes=dict(registro.antes), depois=dict(registro.depois),
        ))
        await self._s.flush()

    async def listar_auditoria(self, limite: int = 100) -> Sequence[RegistroAuditoria]:
        res = await self._s.execute(
            select(AuditoriaConfigModel)
            .order_by(AuditoriaConfigModel.criado_em.desc(), AuditoriaConfigModel.id.desc())
            .limit(limite)
        )
        return [
            RegistroAuditoria(id=m.id, usuario=m.usuario, chaves=list(m.chaves or []),
                              antes=dict(m.antes or {}), depois=dict(m.depois or {}), criado_em=m.criado_em)
            for m in res.scalars()
        ]


def _plano(m: PlanoCompartilhadoModel) -> PlanoCompartilhado:
    return PlanoCompartilhado(
        token=m.token, raiz=m.raiz, versao=m.versao, dados=dict(m.dados or {}), origem=m.origem,
        revogado=m.revogado, criado_por=m.criado_por, criado_em=m.criado_em,
    )


class RepositorioPlanosDB(RepositorioPlanos):
    def __init__(self, sessao: AsyncSession) -> None:
        self._s = sessao

    async def por_token(self, token: str) -> PlanoCompartilhado | None:
        m = await self._s.get(PlanoCompartilhadoModel, token)
        return _plano(m) if m else None

    async def da_cadeia(self, raiz: str) -> Sequence[PlanoCompartilhado]:
        res = await self._s.execute(
            select(PlanoCompartilhadoModel).where(PlanoCompartilhadoModel.raiz == raiz).order_by(PlanoCompartilhadoModel.versao)
        )
        return [_plano(m) for m in res.scalars()]

    async def criar(self, plano: PlanoCompartilhado) -> PlanoCompartilhado:
        m = PlanoCompartilhadoModel(
            token=plano.token, raiz=plano.raiz, versao=plano.versao, origem=plano.origem,
            dados=dict(plano.dados), criado_por=plano.criado_por,
        )
        self._s.add(m)
        await self._s.flush()
        return _plano(m)

    async def revogar(self, token: str) -> bool:
        m = await self._s.get(PlanoCompartilhadoModel, token)
        if not m:
            return False
        m.revogado = True
        await self._s.flush()
        return True

    async def recentes(self, limite: int = 100) -> Sequence[PlanoCompartilhado]:
        res = await self._s.execute(
            select(PlanoCompartilhadoModel).order_by(PlanoCompartilhadoModel.criado_em.desc()).limit(limite)
        )
        return [_plano(m) for m in res.scalars()]


class RepositorioCredencialBoraVenderDB(RepositorioCredencialBoraVender):
    def __init__(self, sessao: AsyncSession) -> None:
        self._s = sessao

    async def obter(self) -> CredencialArmazenada | None:
        obj = await self._s.get(CredencialBoraVenderModel, ID_CREDENCIAL)
        if obj is None:
            return None
        return CredencialArmazenada(
            token=obj.token,
            atualizado_em=obj.atualizado_em,
            atualizado_por=obj.atualizado_por,
        )

    async def salvar(self, credencial: CredencialArmazenada) -> CredencialArmazenada:
        obj = await self._s.get(CredencialBoraVenderModel, ID_CREDENCIAL)
        if obj is None:
            obj = CredencialBoraVenderModel(id=ID_CREDENCIAL, token=credencial.token)
            self._s.add(obj)
        obj.token = credencial.token
        obj.atualizado_por = credencial.atualizado_por
        await self._s.flush()
        return CredencialArmazenada(
            token=obj.token,
            atualizado_em=obj.atualizado_em,
            atualizado_por=obj.atualizado_por,
        )


# ----- conversões ORM -> domínio -----

def _para_usuario(o: UsuarioModel) -> UsuarioAdmin:
    return UsuarioAdmin(
        id=o.id,
        email=o.email,
        nome=o.nome,
        senha_hash=o.senha_hash,
        ativo=o.ativo,
        criado_em=o.criado_em,
    )


def _para_catalogo(o: EmpreendimentoCatalogoModel) -> EmpreendimentoCatalogo:
    return EmpreendimentoCatalogo(
        slug=o.slug,
        documento=dict(o.documento or {}),
        ordem=o.ordem,
        bv_id=o.bv_id,
        atualizado_em=o.atualizado_em,
    )
