"""Casos de uso dos planos compartilhados por link."""
from __future__ import annotations

import json
import secrets
from collections.abc import Sequence
from typing import Any

from ...domain.exceptions import OperacaoNaoPermitida
from ...domain.planos import PlanoCompartilhado
from ...domain.repositorios_dados import RepositorioPlanos

TAMANHO_MAXIMO = 200_000  # bytes do JSON do plano


class PlanoNaoEncontrado(Exception):
    pass


class PlanoRevogado(Exception):
    pass


class CompartilharPlano:
    """Grava uma versão nova e imutável. Com `origem`, entra na mesma cadeia como próxima versão."""

    def __init__(self, repositorio: RepositorioPlanos) -> None:
        self._r = repositorio

    async def executar(self, dados: dict[str, Any], origem: str | None = None, criado_por: str | None = None) -> PlanoCompartilhado:
        if len(json.dumps(dados, ensure_ascii=False).encode()) > TAMANHO_MAXIMO:
            raise OperacaoNaoPermitida("O plano é grande demais para compartilhar.")
        token = secrets.token_urlsafe(18)  # 144 bits, não previsível
        if origem:
            anterior = await self._r.por_token(origem)
            if anterior is None:
                raise PlanoNaoEncontrado(origem)
            cadeia = await self._r.da_cadeia(anterior.raiz)
            return await self._r.criar(PlanoCompartilhado(
                token=token, raiz=anterior.raiz, versao=max(p.versao for p in cadeia) + 1,
                dados=dados, origem=origem, criado_por=criado_por,
            ))
        return await self._r.criar(PlanoCompartilhado(token=token, raiz=token, versao=1, dados=dados, criado_por=criado_por))


class ObterPlano:
    def __init__(self, repositorio: RepositorioPlanos) -> None:
        self._r = repositorio

    async def executar(self, token: str) -> tuple[PlanoCompartilhado, Sequence[PlanoCompartilhado]]:
        plano = await self._r.por_token(token)
        if plano is None:
            raise PlanoNaoEncontrado(token)
        if plano.revogado:
            raise PlanoRevogado(token)
        return plano, await self._r.da_cadeia(plano.raiz)


class RevogarPlano:
    def __init__(self, repositorio: RepositorioPlanos) -> None:
        self._r = repositorio

    async def executar(self, token: str) -> None:
        if not await self._r.revogar(token):
            raise PlanoNaoEncontrado(token)


class ListarPlanos:
    def __init__(self, repositorio: RepositorioPlanos) -> None:
        self._r = repositorio

    async def executar(self, limite: int = 100) -> Sequence[PlanoCompartilhado]:
        return await self._r.recentes(limite)
