import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useDados } from '../../context/DadosContext.jsx';
import { mensagemErro, salvarSite } from '../../services/admin.js';
import { BASES_PRO_SOLUTO, BASE_PADRAO, POLITICAS_PADRAO, RANKINGS, politicasDoSite } from '../../utils/analiseRisco.js';

// Admin → Análise de risco: políticas de cada ranking e a faixa de "atenção" do Simulador Audaz.
// Fica na config do site: analiseRisco = { politicas: { ouro: {...} }, atencao: 0.9 }. Percentuais em fração.
const CAMPOS = [
  ['proSoluto', 'Pró-soluto', '%'],
  ['prazoMax', 'Prazo máximo', 'x'],
  ['comprometimentoTotal', 'Comprometimento total (% da renda)', '%'],
  ['comprometimentoConstrutora', 'Construtora (% da renda)', '%'],
];
const editavel = (k) => RANKINGS.filter((r) => r !== 'nao_elegivel').includes(k);
const paraTela = (v, un) => (v == null ? '' : un === '%' ? String(Math.round(v * 10000) / 100).replace('.', ',') : String(v));
const daTela = (t, un) => {
  const n = Number(String(t).replace(',', '.'));
  if (!String(t).trim() || !Number.isFinite(n) || n < 0) return null;
  return un === '%' ? n / 100 : Math.round(n);
};

function formDoSite(site) {
  const { politicas, atencao, baseProSoluto } = politicasDoSite(site);
  return {
    atencao: paraTela(atencao, '%'),
    baseProSoluto,
    politicas: Object.fromEntries(RANKINGS.filter(editavel).map((k) => [k, Object.fromEntries(CAMPOS.map(([c, , un]) => [c, paraTela(politicas[k][c], un)]))])),
  };
}

export default function AdminAnaliseRisco() {
  const { site } = useDados();
  const [form, setForm] = useState(() => formDoSite(site));
  const [aviso, setAviso] = useState(null);
  const [salvando, setSalvando] = useState(false);

  const salvo = JSON.stringify(site.analiseRisco || {});
  useEffect(() => setForm(formDoSite(site)), [salvo]); // eslint-disable-line react-hooks/exhaustive-deps

  const muda = (k, c) => (e) => setForm((f) => ({ ...f, politicas: { ...f.politicas, [k]: { ...f.politicas[k], [c]: e.target.value } } }));

  async function salvar(e) {
    e.preventDefault();
    const politicas = {};
    for (const k of Object.keys(form.politicas)) {
      politicas[k] = {};
      for (const [c, rotulo, un] of CAMPOS) {
        const v = daTela(form.politicas[k][c], un);
        if (v == null) return setAviso({ erro: true, texto: `Preencha “${rotulo}” do ranking ${POLITICAS_PADRAO[k].rotulo}.` });
        politicas[k][c] = v;
      }
    }
    const atencao = daTela(form.atencao, '%');
    if (atencao == null || atencao <= 0 || atencao >= 1) return setAviso({ erro: true, texto: 'A faixa de atenção deve ficar entre 1% e 99% do limite.' });
    setSalvando(true);
    try {
      await salvarSite({ analiseRisco: { politicas, atencao, baseProSoluto: form.baseProSoluto } });
      setAviso({ texto: 'Salvo! O Simulador Audaz já usa estas políticas.' });
    } catch (falha) {
      setAviso({ erro: true, texto: mensagemErro(falha) });
    } finally {
      setSalvando(false);
    }
  }

  return (
    <form className="admin-editor" onSubmit={salvar}>
      <div className="admin__cabecalho">
        <div>
          <h1>Análise de risco</h1>
          <p>Políticas de cada ranking usadas no painel “Análise de risco do cliente” do Simulador Audaz. Elas só avaliam a proposta: não mudam nenhum cálculo financeiro.</p>
        </div>
        <Link to="/simulador/audaz" target="_blank" className="btn btn--ghost">Abrir simulador</Link>
      </div>

      <fieldset className="admin-bloco">
        <legend>Políticas por ranking</legend>
        <div className="arisco__tabela">
          <table>
            <thead><tr><th>Ranking</th>{CAMPOS.map(([c, rotulo]) => <th key={c}>{rotulo}</th>)}</tr></thead>
            <tbody>
              {Object.keys(form.politicas).map((k) => (
                <tr key={k}>
                  <th>{POLITICAS_PADRAO[k].rotulo}</th>
                  {CAMPOS.map(([c, rotulo, un]) => (
                    <td key={c}>
                      <label className="arisco__campo">
                        <input inputMode="decimal" value={form.politicas[k][c]} onChange={muda(k, c)} aria-label={`${rotulo} — ${POLITICAS_PADRAO[k].rotulo}`} />
                        <span>{un}</span>
                      </label>
                    </td>
                  ))}
                </tr>
              ))}
              <tr className="arisco__nao"><th>Não elegível</th><td colSpan={CAMPOS.length}>Não parcela pró-soluto.</td></tr>
            </tbody>
          </table>
        </div>
        <button type="button" className="btn btn--ghost" onClick={() => setForm((f) => ({ ...f, ...formDoSite({}), atencao: f.atencao, baseProSoluto: f.baseProSoluto }))}>Voltar à tabela de referência</button>
      </fieldset>

      <fieldset className="admin-bloco">
        <legend>Base do pró-soluto</legend>
        <p className="admin-dica admin-dica--bloco">
          Pró-soluto = saldo parcelado com a construtora ÷ base. O padrão reproduz o simulador de referência
          (Corretor Desenrolado): 20.809,84 ÷ (237.600 − 27.000 − 1.000) = 9,93%.
        </p>
        {Object.entries(BASES_PRO_SOLUTO).map(([k, rotulo]) => (
          <label key={k} className="arisco__opcao">
            <input type="radio" name="baseProSoluto" value={k} checked={form.baseProSoluto === k} onChange={() => setForm((f) => ({ ...f, baseProSoluto: k }))} />
            {rotulo}{k === BASE_PADRAO && <small> (padrão)</small>}
          </label>
        ))}
      </fieldset>

      <fieldset className="admin-bloco">
        <legend>Faixa de atenção</legend>
        <p className="admin-dica admin-dica--bloco">
          O indicador fica “ATENÇÃO — PRÓXIMO DO LIMITE” a partir desta porcentagem do limite oficial. Os limites não mudam:
          acima do limite continua “FORA DO LIMITE”. Ex.: 90% num limite de 50% → atenção a partir de 45%.
        </p>
        <label className="arisco__campo arisco__campo--atencao">
          <input inputMode="decimal" value={form.atencao} onChange={(e) => setForm((f) => ({ ...f, atencao: e.target.value }))} aria-label="Faixa de atenção" />
          <span>% do limite</span>
        </label>
      </fieldset>

      <div className="admin-rodape">
        {aviso && <p className={aviso.erro ? 'admin-erro' : 'admin-ok'}>{aviso.texto}</p>}
        <button type="submit" className="btn btn--primary" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar e publicar'}</button>
      </div>
    </form>
  );
}
