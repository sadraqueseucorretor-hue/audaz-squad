"""Planos compartilhados por link: versões imutáveis, cadeia, revogação e privacidade."""
from __future__ import annotations

from fastapi.testclient import TestClient

from app.main import app

ADMIN = {"email": "admin@teste.com", "senha": "senha123"}
BASE = "/api/v1/planos"


def _logar(c: TestClient) -> dict:
    r = c.post("/api/v1/auth/login", json=ADMIN)
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def test_fluxo_corretor_gerente_corretor():
    with TestClient(app) as c:
        # corretor compartilha (sem login)
        r = c.post(BASE, json={"dados": {"cliente": "Maria", "valorImovel": "237.600,00", "prazo": 84}})
        assert r.status_code == 201
        v1 = r.json()
        assert v1["versao"] == 1 and len(v1["token"]) >= 20
        assert r.headers["x-robots-tag"].startswith("noindex")

        aberto = c.get(f"{BASE}/{v1['token']}")
        assert aberto.status_code == 200
        assert aberto.json()["dados"]["cliente"] == "Maria"
        assert aberto.headers["cache-control"] == "no-store"

        # gerente altera e devolve: nova versão na mesma cadeia
        v2 = c.post(BASE, json={"dados": {"cliente": "Maria", "valorImovel": "237.600,00", "prazo": 72}, "origem": v1["token"]}).json()
        assert v2["versao"] == 2 and v2["raiz"] == v1["token"] and v2["token"] != v1["token"]

        # cada link abre a sua versão; a antiga continua preservada e sabe qual é a mais recente
        antigo = c.get(f"{BASE}/{v1['token']}").json()
        novo = c.get(f"{BASE}/{v2['token']}").json()
        assert antigo["dados"]["prazo"] == 84 and novo["dados"]["prazo"] == 72
        assert antigo["mais_recente"] == v2["token"] == novo["mais_recente"]
        assert [x["versao"] for x in novo["versoes"]] == [1, 2]

        # corretor continua a partir da v2
        v3 = c.post(BASE, json={"dados": {"prazo": 60}, "origem": v2["token"]}).json()
        assert v3["versao"] == 3 and v3["raiz"] == v1["token"]


def test_link_inexistente_revogacao_e_admin():
    with TestClient(app) as c:
        assert c.get(f"{BASE}/naoexiste").status_code == 404
        assert c.post(BASE, json={"dados": {}, "origem": "naoexiste"}).status_code == 404
        t = c.post(BASE, json={"dados": {"cliente": "João"}}).json()["token"]
        # listar e revogar exigem admin
        assert c.get(BASE).status_code == 401
        assert c.delete(f"{BASE}/{t}").status_code == 401
        h = _logar(c)
        assert any(p["token"] == t and p["cliente"] == "João" for p in c.get(BASE, headers=h).json())
        assert c.delete(f"{BASE}/{t}", headers=h).status_code == 204
        assert c.get(f"{BASE}/{t}").status_code == 410
