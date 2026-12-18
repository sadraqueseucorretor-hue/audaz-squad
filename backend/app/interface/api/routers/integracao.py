"""Rotas de integração: gestão do token do Bora Vender guardado no servidor.

Protegidas: só o admin logado sobe um novo token ou consulta o status.
A tela admin usa o status (segundos_restantes/expirado) para a contagem
regressiva e o alerta de vencimento.
"""
from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Query

from ....application.use_cases.credencial_bora_vender import StatusCredencial
from ..deps import (
    ClienteDep,
    ConfigDep,
    CredencialDep,
    SalvarCredencialDep,
    StatusCredencialDep,
    UsuarioAtualDep,
)
from ..schemas import SalvarTokenIn, StatusCredencialOut

router = APIRouter(prefix="/integracao/bora-vender", tags=["integração"])


def _para_saida(s: StatusCredencial) -> StatusCredencialOut:
    i = s.info
    return StatusCredencialOut(
        usuario=i.usuario,
        email=i.email,
        atividade=i.atividade,
        emitido_em=i.emitido_em,
        expira_em=i.expira_em,
        expirado=i.expirado,
        segundos_restantes=i.segundos_restantes,
        atualizado_em=s.atualizado_em,
        atualizado_por=s.atualizado_por,
    )


@router.put("/token", response_model=StatusCredencialOut, summary="Salva um novo token")
async def salvar_token(
    corpo: SalvarTokenIn, usuario: UsuarioAtualDep, caso_de_uso: SalvarCredencialDep
) -> StatusCredencialOut:
    status = await caso_de_uso.executar(corpo.token, por=usuario.email)
    return _para_saida(status)


@router.get(
    "/token/status",
    response_model=StatusCredencialOut,
    summary="Validade do token atual (para a contagem regressiva)",
)
async def status_token(
    usuario: UsuarioAtualDep, caso_de_uso: StatusCredencialDep
) -> StatusCredencialOut:
    return _para_saida(await caso_de_uso.executar())


def _amostra(dado: Any) -> dict[str, str]:
    """Nome de cada campo simples com um exemplo curto do valor (para descobrir nomes de campo)."""
    if not isinstance(dado, dict):
        return {}
    return {
        str(k): str(v)[:60]
        for k, v in dado.items()
        if not isinstance(v, (dict, list))
    }


def _primeira_unidade(payload: Any) -> Any:
    for bloco in (payload or {}).get("blocos") or []:
        for andar in bloco.get("andar") or []:
            for unidade in andar.get("unidades") or []:
                return unidade
    return None


@router.get("/campos", summary="Campos que o Bora Vender envia (diagnóstico do admin)")
async def campos(
    usuario: UsuarioAtualDep,
    cliente: ClienteDep,
    credencial: CredencialDep,
    config: ConfigDep,
    empreendimento_id: str | None = Query(None, description="Também mostra uma unidade deste empreendimento."),
) -> dict[str, Any]:
    """Mostra um empreendimento (e, se pedido, uma unidade) como vem do Bora Vender, só os campos
    simples, para saber o nome exato de campos como a previsão de entrega."""
    resposta: dict[str, Any] = {"empreendimento": {}, "unidade": {}}
    for unidade_de_negocio in config.unidades_de_negocio:
        dados = await cliente.get_json(
            "empreendimento/obter",
            credencial,
            params={"unidadeDeNegocio": unidade_de_negocio, "regional": config.regional, "somenteDisponiveis": "false"},
        )
        if isinstance(dados, list):
            escolhido = next(
                (d for d in dados if d and str(d.get("idEmpreendimentoSales")) == str(empreendimento_id)),
                None,
            ) or (dados[0] if dados and not empreendimento_id else None)
            if escolhido:
                resposta["empreendimento"] = _amostra(escolhido)
                break
    if empreendimento_id:
        payload = await cliente.get_json(
            "unidade/obter-espelho-de-vendas", credencial, params={"IdEmpreendimentoSales": empreendimento_id}
        )
        resposta["unidade"] = _amostra(_primeira_unidade(payload))
    return resposta
