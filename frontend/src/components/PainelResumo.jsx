import { useState } from 'react';
import Icon from './Icon.jsx';
import SmartImage from './SmartImage.jsx';
import { fmtPct } from '../utils/analiseRisco.js';

// Painel "Resumo da proposta" (coluna da direita): explica o plano em passos simples.
// Só exibe o que o motor financeiro, as regras e a análise de risco já calcularam.

const brl = (v) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dataBR = (iso) => (iso ? iso.split('-').reverse().join('/') : '—');
const ICONE_RECURSO = { financiamento: 'bank', subsidio: 'heart', fgts: 'layers', outro: 'coin' };
const COR_RECURSO = { financiamento: '#022859', subsidio: '#1f9d55', fgts: '#3b82c4', outro: '#8d97a6' };
const pctDe = (parte, todo) => (todo > 0 ? `${((parte / todo) * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%` : '—');
const somar = (xs) => Math.round(xs.reduce((t, x) => t + (Number(x.valor) || 0), 0) * 100) / 100;
const INDICADOR = { proSoluto: 'Pró-soluto', total: 'Comprometimento total da renda', construtora: 'Parcela da construtora na renda' };

export default function PainelResumo({
  s, r, lido, ok, problemas, config, rotuloRanking, foto, entregaTexto, analise, comEscalonado,
  onAlternarEscalonado, onFaixas, sugestao, rotuloAto, onUsarSinal, onDetalhes, impressao = false,
}) {
  const [semCorrecao, setSemCorrecao] = useState(false);
  const recursos = lido.recursos.linhas.filter((l) => l.valor);
  const sinais = r.sinais.filter((x) => x.valor);
  const a = analise;
  const valorFinal = lido.descontos.valorFinal;
  const totalSinais = somar(sinais);
  const totalAnuais = somar(r.anuais);

  return (
    <section className={`pres${impressao ? ' pres--pdf' : ''}`} aria-labelledby={impressao ? undefined : 'pres-titulo'}>
      <header className="pres__topo">
        <Icon name="building" size={26} />
        <div>
          <h2 id={impressao ? undefined : 'pres-titulo'}>Resumo da Proposta</h2>
          <p>Entenda, de forma simples, como ficou o plano.</p>
        </div>
        {rotuloRanking && <span className={`pres__ranking pres__ranking--${s.ranking}`}>Ranking: {rotuloRanking}</span>}
      </header>

      <div className="pres__corpo">
        <div className="pres__imovel">
          <div className="pres__foto">{foto ? <SmartImage src={foto} alt={s.empreendimento} largura={480} /> : <Icon name="building" size={30} />}</div>
          <div>
            <h3>{s.empreendimento || 'Escolha o empreendimento'}</h3>
            <ul>
              {s.unidade && <li><Icon name="key" size={14} /> {s.unidade}</li>}
              {s.tipologia && <li><Icon name="grid" size={14} /> {s.tipologia}</li>}
              {s.area && <li><Icon name="layers" size={14} /> {s.area} m²</li>}
              {entregaTexto && <li className="pres__entrega"><Icon name="calendar" size={14} /> Entrega: {entregaTexto}</li>}
            </ul>
          </div>
        </div>

        <ol className="pres__passos">
          <Passo n={1} titulo="Valor do imóvel" sub="Preço de tabela" valor={brl(lido.valorOriginal)} />
          <Passo n={2} titulo="Descontos comerciais" sub="Bônus e condições especiais" valor={lido.descontos.total ? `− ${brl(lido.descontos.total)}` : brl(0)} classe="pres__passo--desc" />
          <Passo n={3} titulo="Valor final do imóvel" sub="Após os descontos" valor={brl(lido.descontos.valorFinal)} classe="pres__passo--final" />
          <li className="pres__passo pres__passo--recursos">
            <span className="pres__n">4</span>
            <div className="pres__rec">
              <b>Recursos que compõem o pagamento</b>
              <small>Fontes que serão usadas para quitar o valor do imóvel.</small>
              {recursos.length ? (
                <>
                  <div className="pres__rec-grade">
                    <ul>
                      {recursos.map((l) => (
                        <li key={l.id}>
                          <span className="pres__rec-ico" style={{ color: COR_RECURSO[l.tipo] || COR_RECURSO.outro }}><Icon name={ICONE_RECURSO[l.tipo] || 'coin'} size={18} /></span>
                          <span>{l.rotulo}<small>{pctDe(l.valor, valorFinal)} do valor final</small></span>
                          <em>{brl(l.valor)}</em>
                        </li>
                      ))}
                    </ul>
                    <div className="pres__total">
                      <small>Total de recursos</small>
                      <strong>{brl(lido.recursos.total)}</strong>
                      <em>cobrem {pctDe(lido.recursos.total, valorFinal)} do valor final</em>
                    </div>
                  </div>
                  {valorFinal > 0 && (
                    <div className="pres__barra" aria-hidden="true">
                      {recursos.map((l) => <span key={l.id} style={{ flexGrow: Math.max(l.valor, 0), background: COR_RECURSO[l.tipo] || COR_RECURSO.outro }} />)}
                      {r.composicao.entrada > 0 && <span className="pres__barra-entrada" style={{ flexGrow: r.composicao.entrada }} />}
                    </div>
                  )}
                  {valorFinal > 0 && r.composicao.entrada > 0 && (
                    <p className="pres__barra-leg"><i /> Recursos <i className="pres__barra-leg--entrada" /> Entrada (5): {pctDe(r.composicao.entrada, valorFinal)}</p>
                  )}
                </>
              ) : <small>Nenhum recurso informado.</small>}
            </div>
          </li>
          <li className="pres__passo pres__passo--entrada">
            <span className="pres__n">5</span>
            <div><b>Sua entrada <span>(valor a pagar à construtora)</span></b><small>Diferença entre o valor final do imóvel e os recursos (4).</small></div>
            <strong>{brl(r.composicao.entrada)}</strong>
          </li>
        </ol>

        <div className="pres__parc">
          <div className="pres__parc-tit">
            <Icon name="calendar" size={22} />
            <div>
              <h3>Plano de pagamento da sua entrada</h3>
              <p>A entrada de <b>{brl(r.composicao.entrada)}</b> será paga em etapas, conforme abaixo:</p>
            </div>
          </div>
          {!ok ? (
            <ul className="pres__pend">{problemas.map((p) => <li key={p}>{p}</li>)}</ul>
          ) : (
            <>
              <div className="pres__parc-grade">
                <ol className="pres__linha">
                  {sinais.map((x, i) => (
                    <li key={x.rotulo} className={i === 0 ? 'pres__etapa pres__etapa--ato' : 'pres__etapa'}>
                      <span className="pres__marco">{i === 0 && <Icon name="check" size={11} strokeWidth={3} />}</span>
                      <div><b>{x.rotulo}</b><small>{dataBR(x.data)}</small></div>
                      <strong>{brl(x.valor)}</strong>
                    </li>
                  ))}
                  {r.anuais.map((x) => (
                    <li key={x.data} className="pres__etapa">
                      <span className="pres__marco" />
                      <div><b>Anual</b><small>{dataBR(x.data)}</small></div>
                      <strong>{brl(x.valor)}</strong>
                    </li>
                  ))}
                  {r.sinalCom && (
                    <li className="pres__etapa">
                      <span className="pres__marco" />
                      <div><b>Sinal com · {r.sinalCom.vezes}x de {brl(r.sinalCom.parcelas[0].valor)}</b><small>{dataBR(r.sinalCom.parcelas[0].data)} a {dataBR(r.sinalCom.parcelas.at(-1).data)}</small></div>
                      <strong>{brl(r.sinalCom.valor)}</strong>
                    </li>
                  )}
                  <li className="pres__etapa pres__etapa--saldo">
                    <span className="pres__marco" />
                    <div><b>Saldo da entrada</b><small>A parcelar em {r.quantidadeParcelas}x</small></div>
                    <strong>{brl(r.saldo)}</strong>
                  </li>
                </ol>
                {config.mostrarLinear ? (
                  <div className="pres__parcela">
                    <div className="pres__parcela-topo">
                      <span>Parcela da entrada</span>
                      <strong>{brl(semCorrecao ? r.linear.semCorrecao : r.linear.parcela)}</strong>
                      <b>{r.quantidadeParcelas} parcelas mensais</b>
                      <small>{semCorrecao ? '(parcela sem correção)' : '(parcelas já corrigidas)'}</small>
                    </div>
                    <div className="pres__parcela-datas">
                      <Icon name="calendar" size={20} />
                      <p>1ª parcela: <b>{dataBR(r.datas.primeiraParcela)}</b></p>
                    </div>
                    {!impressao && <label className="pres__toggle">
                      <input type="checkbox" checked={semCorrecao} onChange={(e) => setSemCorrecao(e.target.checked)} /> Ver parcela sem correção
                    </label>}
                  </div>
                ) : (
                  <div className="pres__parcela pres__parcela-datas">
                    <Icon name="calendar" size={20} />
                    <p>{r.quantidadeParcelas} parcelas mensais<br />1ª parcela: <b>{dataBR(r.datas.primeiraParcela)}</b></p>
                  </div>
                )}
              </div>
              <div className="pres__totais">
                <div><Icon name="coin" size={26} /><span>Total da entrada<strong className="pres__pilula">{brl(r.composicao.entrada)}</strong></span></div>
                <div><Icon name="doc" size={26} /><span>Total pago nos sinais<strong>{brl(totalSinais)}</strong></span></div>
                {totalAnuais > 0 && <div><Icon name="calendar" size={26} /><span>Total nas anuais<strong>{brl(totalAnuais)}</strong></span></div>}
                {r.sinalCom && <div><Icon name="coin" size={26} /><span>Sinal com<strong>{brl(r.sinalCom.valor)}</strong></span></div>}
              </div>
            </>
          )}
          {ok && (comEscalonado ? (
            <div className="pres__esc">
              <div className="pres__esc-topo">
                <b>Fluxo escalonado</b>
                {!impressao && <label>Faixas <select value={s.faixas} onChange={onFaixas}>{[...new Set([...config.faixas, Number(s.faixas)])].sort((x, y) => x - y).map((f) => <option key={f}>{f}</option>)}</select></label>}
                {config.mostrarLinear && !impressao && <button type="button" className="sim__link" onClick={onAlternarEscalonado}><Icon name="eyeOff" size={14} /> Ocultar</button>}
              </div>
              <ul>{r.escalonado.grupos.map((g) => <li key={g.de}><span>{g.de}–{g.ate}</span><b>{brl(g.valor)}</b></li>)}</ul>
            </div>
          ) : !impressao && (
            <button type="button" className="pres__mostrar" onClick={onAlternarEscalonado}><Icon name="eye" size={15} /> Mostrar plano escalonado</button>
          ))}
        </div>

        <div id={impressao ? undefined : 'sim-risco'} className={`pres__risco pres__risco--${a.resumo}`}>
          <div className="pres__risco-tit">
            <Icon name="alert" size={22} />
            <div><b>Análise de viabilidade</b><small>{a.completo ? (a.resumo === 'dentro' ? 'Dentro da política' : 'Fora da política') : 'Faltam dados'}</small></div>
          </div>
          {a.completo ? a.indicadores.map((i) => (
            <div key={i.chave} className={`pres__ind pres__ind--${i.situacao}`}>
              <small>{INDICADOR[i.chave] || i.rotulo}</small>
              <b>{i.valor != null ? fmtPct(i.valor) : '—'} <span aria-label={i.situacao === 'fora' ? 'fora do limite' : 'dentro do limite'}>{i.situacao === 'fora' ? '✕' : '✓'}</span></b>
              <em>até {i.limite != null ? fmtPct(i.limite) : '—'}</em>
            </div>
          )) : (
            <p className="pres__risco-falta">{a.alertas.filter((x) => x.nivel === 'info').map((x) => x.texto).join(' ')}</p>
          )}
        </div>
        {a.completo && a.alertas.some((x) => x.nivel === 'alto') && (
          <ul className="rres__alertas">{a.alertas.filter((x) => x.nivel === 'alto').slice(0, 3).map((x) => <li key={x.texto}>{x.texto}</li>)}</ul>
        )}
        {sugestao && (sugestao.motivo ? (
          <p className="rres__sinal rres__sinal--nao">{sugestao.motivo}</p>
        ) : (
          <div className="rres__sinal">
            <span>Para entrar na política</span>
            <strong>+ {brl(sugestao.adicional)} de sinal</strong>
            <small>{rotuloAto} passaria para {brl(sugestao.atoNovo)} · parcela {brl(sugestao.parcela)}</small>
            {!impressao && <button type="button" className="btn btn--ghost" onClick={() => onUsarSinal(sugestao.atoNovo)}>Usar este sinal</button>}
          </div>
        ))}
        {!impressao && <button type="button" className="sim__link pres__detalhes" onClick={onDetalhes}><Icon name="list" size={14} /> Detalhes e memória do risco</button>}
      </div>
    </section>
  );
}

function Passo({ n, titulo, sub, valor, classe = '' }) {
  return (
    <li className={`pres__passo ${classe}`}>
      <span className="pres__n">{n}</span>
      <div><b>{titulo}</b><small>{sub}</small></div>
      <strong>{valor}</strong>
    </li>
  );
}
