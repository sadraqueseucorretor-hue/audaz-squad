import { useMemo, useState } from 'react';
import Icon from './Icon.jsx';
import { SITUACAO, analisarRisco, compararHomologacao, fmtPP, fmtPct, focoNoLinear } from '../utils/analiseRisco.js';

const brl = (v) => (v == null ? '—' : v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));
const bruto = (f) => (f == null ? '—' : `${(f * 100).toLocaleString('pt-BR', { maximumFractionDigits: 6 })}%`);
const pct2 = (n) => (n == null ? '—' : `${n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`);

const RESUMO = {
  incompleta: { titulo: 'Análise incompleta', texto: 'Faltam dados para avaliar a proposta.' },
  dentro: { titulo: 'Sem pendências nas políticas do ranking', texto: 'Os indicadores estão dentro dos limites. Isso não é aprovação: a decisão é da análise de crédito.' },
  atencao: { titulo: 'Atenção', texto: 'Há indicadores próximos do limite. Não é aprovação nem reprovação: confira os riscos abaixo.' },
  fora: { titulo: 'Fora da política', texto: 'Nenhum dos fluxos se enquadra nas políticas do ranking. Ajuste o plano ou revise o enquadramento.' },
};
const PLANO = { dentro: 'Dentro do limite', atencao: 'Atenção', fora: 'Fora do limite', sem_dados: 'Dados insuficientes' };

// Painel ANÁLISE DE RISCO DO CLIENTE: só lê o resultado do motor financeiro (r) e os dados do cliente.
// Nada aqui muda os valores da proposta.
// Ranking, renda e parcela do financiamento vêm da seção "Dados do cliente" (cliente); aqui ficam só
// as outras parcelas do cliente e a comparação de homologação (risco).
export default function AnaliseRisco({ r, cliente, risco, onRisco, config, lerNumero, anuais, escalonado = true }) {
  const [homologar, setHomologar] = useState(false);
  const dados = {
    ranking: cliente.ranking,
    renda: cliente.renda,
    parcelaFinanciamento: cliente.parcelaFinanciamento,
    outrasParcelas: lerNumero(risco.outrasParcelas),
  };
  const a = useMemo(() => {
    const completa = analisarRisco(r, dados, config);
    return escalonado ? completa : focoNoLinear(completa); // escalonado oculto: avalia só o linear
  }, [r, JSON.stringify(dados), config, escalonado]); // eslint-disable-line react-hooks/exhaustive-deps
  const p = a.politica;
  const resumo = a.soLinear && a.resumo === 'fora'
    ? { ...RESUMO.fora, texto: 'O fluxo linear não se enquadra nas políticas do ranking. Ajuste o plano, revise o enquadramento ou mostre o plano escalonado.' }
    : RESUMO[a.resumo];
  const ref = risco.referencia || {};
  const alertas = [...a.alertas, ...anuais.problemas.map((texto) => ({ nivel: 'alto', tipo: 'anual', texto }))];
  const comparacao = compararHomologacao(a.indicadores, Object.fromEntries(
    Object.entries(ref).map(([k, v]) => [k, String(v).trim() ? lerNumero(v) : null]),
  ));

  return (
    <section className="sim__card risco" aria-labelledby="risco-titulo">
      <header className="risco__topo">
        <h2 id="risco-titulo"><Icon name="alert" size={20} /> Análise de risco do cliente</h2>
        <p>Avalia a proposta calculada acima pelas políticas do ranking. Não altera nenhum valor da simulação.</p>
      </header>

      <div className="risco__dados">
        <dl>
          <div><dt>Ranking</dt><dd>{cliente.ranking ? config.politicas[cliente.ranking]?.rotulo : '—'}</dd></div>
          <div><dt>Renda bruta</dt><dd>{brl(cliente.renda)}</dd></div>
          <div><dt>Parcela do financiamento</dt><dd>{brl(cliente.parcelaFinanciamento)}</dd></div>
        </dl>
        <a href="#secao-cliente" className="risco__editar">Editar em Dados do cliente</a>
        <Valor rotulo="Outras parcelas mensais do cliente" valor={risco.outrasParcelas} onChange={(e) => onRisco({ ...risco, outrasParcelas: e.target.value })} lerNumero={lerNumero} />
      </div>
      <p className="sim__ajuda">Ranking comercial não é aprovação bancária: ele só define as políticas usadas nesta análise.</p>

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
        {a.completo && (
          <span className="risco__planos">
            <span className={`risco__plano risco__plano--${a.planos.linear}`}>Fluxo linear: {PLANO[a.planos.linear]}</span>
            {escalonado && <span className={`risco__plano risco__plano--${a.planos.escalonado}`}>Fluxo escalonado: {PLANO[a.planos.escalonado]}</span>}
          </span>
        )}
      </div>

      <h3 className="risco__subtitulo">Fluxo linear</h3>
      <div className="risco__indicadores">
        {a.indicadores.map((i) => <CartaoIndicador key={i.chave} i={i} atencao={a.atencao} />)}
      </div>

      {escalonado && a.escalonado.faixas.length > 0 && (
        <>
          <h3 className="risco__subtitulo">Fluxo escalonado — cada faixa</h3>
          <div className="risco__tabela">
            <table>
              <thead>
                <tr><th>Faixa</th><th className="num">Parcela</th><th className="num">Construtora</th><th className="num">Margem</th><th className="num">Total</th><th className="num">Margem</th><th>Situação</th></tr>
              </thead>
              <tbody>
                {a.escalonado.faixas.map((f) => (
                  <tr key={f.de} className={`risco__faixa--${f.situacao}`}>
                    <td>
                      <b>{f.periodo}</b>{f === a.escalonado.faixaMaior && <em className="risco__maior">maior parcela</em>}
                      {f.meses && <small>{f.meses}</small>}
                    </td>
                    <td className="num">{brl(f.valor)}</td>
                    <td className="num">{f.construtora.valor != null ? fmtPct(f.construtora.valor) : '—'}<small>limite {f.construtora.limite != null ? fmtPct(f.construtora.limite) : '—'}</small></td>
                    <td className="num">{margem(f.construtora)}</td>
                    <td className="num">{f.total.valor != null ? fmtPct(f.total.valor) : '—'}<small>limite {f.total.limite != null ? fmtPct(f.total.limite) : '—'}</small></td>
                    <td className="num">{margem(f.total)}</td>
                    <td><span className="risco__selo">{SITUACAO[f.situacao]}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="sim__nota">Total da faixa = (parcela da faixa + financiamento + outras parcelas) ÷ renda. Construtora = parcela da faixa ÷ renda. Cada faixa é conferida sozinha, sem média.</p>
        </>
      )}

      {anuais.linhas.length > 0 && (
        <>
          <h3 className="risco__subtitulo">Anuais — limite de {Math.round(anuais.limiteRenda * 100)}% da renda por anual</h3>
          <div className="risco__tabela">
            <table>
              <thead><tr><th>Anual</th><th className="num">Valor</th><th className="num">Limite</th><th className="num">Ainda pode usar</th><th>Situação</th></tr></thead>
              <tbody>
                {anuais.linhas.map((l) => (
                  <tr key={l.i} className={`risco__faixa--${l.erros.length ? 'fora' : 'dentro'}`}>
                    <td>{l.rotulo}</td>
                    <td className="num">{brl(l.valor)}</td>
                    <td className="num">{brl(l.limite)}</td>
                    <td className="num">{l.restante != null ? brl(l.restante) : '—'}</td>
                    <td><span className="risco__selo">{l.erros.length ? 'FORA DA REGRA' : 'DENTRO DO LIMITE'}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="sim__nota">Regra própria dos anuais (não é o comprometimento mensal nem a política do ranking).</p>
        </>
      )}

      <h3 className="risco__subtitulo">Riscos identificados</h3>
      {alertas.length === 0 ? (
        <p className="sim__nota">Nenhum risco identificado nas políticas do ranking.</p>
      ) : (
        <ul className="risco__alertas">
          {alertas.map((x) => <li key={x.texto} className={`risco__alerta--${x.nivel}`}>{x.texto}</li>)}
        </ul>
      )}

      <div className="risco__homologacao">
        <button type="button" className="sim__memoria-botao" onClick={() => setHomologar((v) => !v)} aria-expanded={homologar}>
          <Icon name="list" size={18} /> Comparar com o sistema de referência (homologação) {homologar ? '▲' : '▼'}
        </button>
        {homologar && (
          <div className="risco__tabela">
            <table>
              <thead><tr><th>Indicador</th><th className="num">Audaz</th><th className="num">Referência</th><th className="num">Diferença</th><th>Resultado</th></tr></thead>
              <tbody>
                {comparacao.map((c) => (
                  <tr key={c.chave}>
                    <td>{c.rotulo}</td>
                    <td className="num">{pct2(c.audaz)}</td>
                    <td className="num">
                      <label className="risco__ref">
                        <input
                          inputMode="decimal" placeholder="0,00" value={ref[c.chave] || ''} aria-label={`${c.rotulo} no sistema de referência`}
                          onChange={(e) => onRisco({ ...risco, referencia: { ...ref, [c.chave]: e.target.value } })}
                        />%
                      </label>
                    </td>
                    <td className="num">{c.diferenca != null ? `${c.diferenca > 0 ? '+' : ''}${c.diferenca.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} p.p.` : '—'}</td>
                    <td>{c.confere == null ? '—' : c.confere ? <span className="risco__ok">Confere</span> : <span className="risco__nao">Diverge</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}

const margem = (i) => (i.margemPP == null ? '—' : (
  <>{fmtPP(i.margemPP)}<small>{i.margemValor >= 0 ? `cabe ${brl(i.margemValor)}` : `passou ${brl(-i.margemValor)}`}</small></>
));

function CartaoIndicador({ i, atencao }) {
  const [aberto, setAberto] = useState(false);
  return (
    <article className={`risco__ind risco__ind--${i.situacao}`}>
      <header>
        <h3>{i.rotulo}</h3>
        <span className="risco__selo">{SITUACAO[i.situacao]}</span>
      </header>
      <p className="risco__valor">{i.valor != null ? fmtPct(i.valor) : '—'}<small>limite {i.limite != null ? fmtPct(i.limite) : '—'}</small></p>
      {i.valor != null && i.limite != null && (
        <div className="risco__barra" aria-hidden="true">
          <i style={{ width: `${Math.min(100, i.limite > 0 ? (i.valor / i.limite) * 100 : 100)}%` }} />
          <b style={{ left: `${atencao * 100}%` }} />
        </div>
      )}
      <dl>
        <div><dt>Margem</dt><dd>{i.margemPP != null ? fmtPP(i.margemPP) : '—'}</dd></div>
        {i.margemValor != null && (
          <div><dt>{i.margemValor >= 0 ? `Ainda cabe (${i.margemRotulo})` : 'Passou do limite em'}</dt><dd>{brl(Math.abs(i.margemValor))}</dd></div>
        )}
      </dl>
      <button type="button" className="risco__memoria-botao" onClick={() => setAberto((v) => !v)} aria-expanded={aberto}>
        Memória de cálculo {aberto ? '▲' : '▼'}
      </button>
      {aberto && (
        <dl className="risco__memoria">
          <div className="risco__formula"><dt>Fórmula</dt><dd>{i.formula}</dd></div>
          {i.entradas.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{brl(v)}</dd></div>)}
          <div><dt>Numerador</dt><dd>{brl(i.numerador)}</dd></div>
          <div><dt>Denominador</dt><dd>{brl(i.denominador)}</dd></div>
          <div><dt>Resultado sem arredondar</dt><dd>{bruto(i.valor)}</dd></div>
          <div><dt>Resultado exibido</dt><dd>{i.valor != null ? fmtPct(i.valor) : '—'}</dd></div>
          <div><dt>Limite</dt><dd>{i.limite != null ? fmtPct(i.limite) : '—'}</dd></div>
          <div><dt>Margem</dt><dd>{i.margemPP != null ? `${fmtPP(i.margemPP)} · ${brl(i.margemValor)}` : '—'}</dd></div>
        </dl>
      )}
    </article>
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
