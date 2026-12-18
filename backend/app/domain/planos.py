"""Planos de pagamento compartilhados por link (Simulador Audaz).

Cada link aponta para UMA versão imutável do plano. Alterar e compartilhar de
novo cria outra versão na mesma cadeia (mesma `raiz`), preservando a anterior.
O token é aleatório e não previsível; o admin pode revogar um link.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime
from typing import Any


@dataclass
class PlanoCompartilhado:
    token: str
    raiz: str
    versao: int
    dados: dict[str, Any] = field(default_factory=dict)
    origem: str | None = None
    revogado: bool = False
    criado_por: str | None = None
    criado_em: datetime | None = None
