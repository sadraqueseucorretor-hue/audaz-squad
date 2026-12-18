import { useMemo } from 'react';
import Icon from './Icon.jsx';
import { RANKINGS, SITUACAO, analisarRisco, fmtPP, fmtPct } from '../utils/analiseRisco.js';

const brl = (v) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const RESUMO = {
  incompleta: { titulo: 'Análise incompleta', texto: 'Faltam dados para avaliar a proposta.' },
  dentro: { titulo: 'Sem pendências nas políticas do ranking', texto: 'Os indicadores estão dentro dos limites. Isso não é aprovação: a decisão é da análise de crédito.' },
  atencao: { titulo: 'Atenção', texto: 'Há indicadores próximos do limite. Não é aprovação nem reprovação: confira os riscos abaixo.' },
  fora: { titulo: 'Fora da política', texto: 'A proposta não se enquadra nas políticas do ranking. Ajuste o plano ou revise o enquadramento.' },
};

// Painel ANÁLISE DE RISCO DO CLIENTE: só lê o resultado do motor financeiro (r) e os dados do cliente.
// Nada aqui muda os valores da proposta.
export default function AnaliseRisco({ r, cliente, onCliente, config, lerNumero }) {
  const dados = {
    ranking: cliente.ranking,
    renda: cliente.renda.trim() ? lerNumero(cliente.renda) : null,
    parcelaFinanciamento: cliente.parcelaFinanciamento.trim() ? lerNumero(cliente.parcelaFinanciamento) : null,
    outrasParcelas: lerNumero(cliente.outrasParcelas),
  };
  const a = useMemo(() => analisarRisco(r, dados, config), [r, JSON.stringify(dados), config]); // eslint-disable-line react-hooks/exhaustive-deps
  const muda = (campo) => (e) => onCliente({ ...cliente, [campo]: e.target.value });
  const p = a.politica;
  const resumo = RESUMO[a.resumo];
  const temFinanciamento = r.composicao?.itens?.some((x) => /financiamento/i.test(x.rotulo));

  return (
    <section className="sim__card risco" aria-labelledby="risco-titulo">
      <header className="risco__topo">
        <h2 id="risco-titulo"><Icon name="alert" size={20} /> Análise de risco do cliente</h2>
        <p>Avalia a proposta calculada acima pelas políticas do ranking. Não altera nenhum valor da simulação.</p>
      </header>

      <div className="sim__campos risco__campos">
        <label className="campo">
          <span>Ranking do cliente</span>
          <select value={cliente.ranking} onChange={muda('ranking')}>
            <option value="">Escolha…</option>
            {RANKINGS.map((k) => <option key={k} value={k}>{config.politicas[k].rotulo}</option>)}
          </select>
        </label>
        <Valor rotulo="Renda bruta mensal" valor={cliente.renda} onChange={muda('renda')} lerNumero={lerNumero} />
        <Valor
          rotulo={temFinanciamento ? 'Parcela do financiamento bancário' : 'Parcela do financiamento (se houver)'}
          valor={cliente.parcelaFinanciamento} onChange={muda('parcelaFinanciamento')} lerNumero={lerNumero}
        />
        <Valor rotulo="Outras parcelas mensais do cliente" valor={cliente.outrasParcelas} onChange={muda('outrasParcelas')} lerNumero={lerNumero} />
      </div>
      <p className="sim__ajuda">O ranking vem da análise do cliente na Direcional (o sistema não tem esse dado). A parcela do financiamento é a da simulação do banco.</p>

      {p && (
        <p className="risco__politica">
          <b>Política {p.rotulo}:</b>{' '}
          {a.ranking === 'nao_elegivel' ? 'não parcela pró-soluto.'
            : `pró-soluto até ${fmtPct(p.proSoluto)} · prazo até ${p.prazoMax}x · comprometimento total até ${fmtPct(p.comprometimentoTotal)} · construtora até ${fmtPct(p.comprometimentoConstrutora)}.`}
          {' '}Atenção a partir de {Math.round(a.atencao * 100)}% do limite.
        </p>
      )}

      <div className={`risco__resumo risco__resumo--${a.resumo}`}>
        <strong>{resumo.titulo}</strong>
        <span>{resumo.texto}</span>
      </div>

      <div className="risco__indicadores">
        {a.indicadores.map((i) => (
          <article key={i.chave} className={`risco__ind risco__ind--${i.situacao}`}>
            <header>
              <h3>{i.rotulo}</h3>
              <span className="risco__selo">{SITUACAO[i.situacao]}</span>
            </header>
            <p className="risco__valor">{i.valor != null ? fmtPct(i.valor) : '—'}<small>limite {i.limite != null ? fmtPct(i.limite) : '—'}</small></p>
            {i.valor != null && i.limite != null && (
              <div className="risco__barra" aria-hidden="true">
                <i style={{ width: `${Math.min(100, i.limite > 0 ? (i.valor / i.limite) * 100 : 100)}%` }} />
                <b style={{ left: `${a.atencao * 100}%` }} />
              </div>
            )}
            <dl>
              <div><dt>Margem</dt><dd>{i.margemPP != null ? fmtPP(i.margemPP) : '—'}</dd></div>
              {i.margemValor != null && (
                <div><dt>{i.margemValor >= 0 ? (i.chave === 'proSoluto' ? 'Ainda cabe no pró-soluto' : 'Ainda cabe por mês') : 'Passou do limite em'}</dt><dd>{brl(Math.abs(i.margemValor))}</dd></div>
              )}
            </dl>
            <small className="risco__formula">{i.formula}</small>
          </article>
        ))}
      </div>

      <h3 className="risco__subtitulo">Riscos identificados</h3>
      {a.alertas.length === 0 ? (
        <p className="sim__nota">Nenhum risco identificado nas políticas do ranking.</p>
      ) : (
        <ul className="risco__alertas">
          {a.alertas.map((x) => <li key={x.texto} className={`risco__alerta--${x.nivel}`}>{x.texto}</li>)}
        </ul>
      )}
    </section>
  );
}

function Valor({ rotulo, valor, onChange, lerNumero }) {
  return (
    <label className="campo sim__dinheiro">
      <span>{rotulo}</span>
      <div>
        <i>R$</i>
        <input
          inputMode="decimal" placeholder="0,00" value={valor} onChange={onChange}
          onBlur={() => {
            if (!String(valor).trim()) return;
            const f = lerNumero(valor).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
            if (f !== valor) onChange({ target: { value: f } });
          }}
        />
      </div>
    </label>
  );
}
