"""Planos do Simulador Audaz compartilhados por link.

Criar e abrir são públicos (o corretor não tem login): quem tem o link — um
token aleatório e não previsível — vê aquela versão. Editar nunca sobrescreve:
compartilhar de novo cria outra versão na mesma cadeia. Listar e revogar
links é só para administradores. Nada aqui deve ser indexado.
"""
from __future__ import annotations

from datetime import timezone
from typing import Any

from fastapi import APIRouter, Body, HTTPException, Response

from ....application.use_cases.planos import (
    CompartilharPlano,
    ListarPlanos,
    ObterPlano,
    PlanoNaoEncontrado,
    PlanoRevogado,
    RevogarPlano,
)
from ....infrastructure.db.repositorios import RepositorioPlanosDB
from ..deps import SessionDep, UsuarioAtualDep

router = APIRouter(prefix="/planos", tags=["planos compartilhados"])

PRIVADO = {"X-Robots-Tag": "noindex, nofollow", "Cache-Control": "no-store"}


def _quando(d):
    # SQLite devolve sem fuso: o que gravamos é sempre UTC
    if d is None:
        return None
    return (d if d.tzinfo else d.replace(tzinfo=timezone.utc)).isoformat()


def _meta(p) -> dict[str, Any]:
    return {"token": p.token, "versao": p.versao, "criado_em": _quando(p.criado_em), "revogado": p.revogado}


@router.post("", status_code=201, summary="Compartilha um plano (cria uma versão nova)")
async def compartilhar(
    sessao: SessionDep, response: Response,
    dados: dict[str, Any] = Body(..., embed=True), origem: str | None = Body(None, embed=True),
) -> dict[str, Any]:
    response.headers.update(PRIVADO)
    try:
        p = await CompartilharPlano(RepositorioPlanosDB(sessao)).executar(dados, origem)
    except PlanoNaoEncontrado:
        raise HTTPException(404, "Plano de origem não encontrado.", headers=PRIVADO)
    return {"token": p.token, "versao": p.versao, "raiz": p.raiz}


@router.get("/{token}", summary="Abre uma versão de um plano compartilhado")
async def abrir(token: str, sessao: SessionDep, response: Response) -> dict[str, Any]:
    response.headers.update(PRIVADO)
    try:
        p, cadeia = await ObterPlano(RepositorioPlanosDB(sessao)).executar(token)
    except PlanoNaoEncontrado:
        raise HTTPException(404, "Link de plano não encontrado.", headers=PRIVADO)
    except PlanoRevogado:
        raise HTTPException(410, "Este link foi revogado.", headers=PRIVADO)
    validas = [c for c in cadeia if not c.revogado]
    recente = max(validas, key=lambda c: c.versao) if validas else p
    return {
        **_meta(p), "raiz": p.raiz, "origem": p.origem, "dados": p.dados,
        "versoes": [_meta(c) for c in validas], "mais_recente": recente.token,
    }


@router.get("", summary="Planos compartilhados recentes (admin)")
async def listar(usuario: UsuarioAtualDep, sessao: SessionDep, limite: int = 100) -> list[dict[str, Any]]:
    itens = await ListarPlanos(RepositorioPlanosDB(sessao)).executar(max(1, min(limite, 500)))
    return [
        {**_meta(p), "raiz": p.raiz, "cliente": p.dados.get("cliente") or "", "empreendimento": p.dados.get("empreendimento") or "",
         "unidade": p.dados.get("unidade") or ""}
        for p in itens
    ]


@router.delete("/{token}", status_code=204, summary="Revoga um link (admin)")
async def revogar(token: str, usuario: UsuarioAtualDep, sessao: SessionDep) -> None:
    try:
        await RevogarPlano(RepositorioPlanosDB(sessao)).executar(token)
    except PlanoNaoEncontrado:
        raise HTTPException(404, "Link de plano não encontrado.", headers=PRIVADO)
