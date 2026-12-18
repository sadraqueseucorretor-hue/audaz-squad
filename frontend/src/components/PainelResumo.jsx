import { useState } from 'react';
import Icon from './Icon.jsx';
import SmartImage from './SmartImage.jsx';
import { fmtPct } from '../utils/analiseRisco.js';

// Painel "Resumo da proposta" (coluna da direita): explica o plano em passos simples.
// Só exibe o que o motor financeiro, as regras e a análise de risco já calcularam.

const brl = (v) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dataBR = (iso) => (iso ? iso.split('-').reverse().join('/') : '—');
const ICONE_RECURSO = { financiamento: 'building', subsidio: 'heart', fgts: 'layers', outro: 'coin' };
const INDICADOR = { proSoluto: 'Pró-soluto', total: 'Comprometimento total da renda', construtora: 'Parcela da construtora na renda' };

export default function PainelResumo({
  s, r, lido, ok, problemas, config, rotuloRanking, foto, entregaTexto, analise, comEscalonado,
  onAlternarEscalonado, onFaixas, sugestao, rotuloAto, onUsarSinal, onDetalhes, impressao = false,
}) {
  const [semCorrecao, setSemCorrecao] = useState(false);
  const recursos = lido.recursos.linhas.filter((l) => l.valor);
  const sinais = r.sinais.filter((x) => x.valor);
  const a = analise;

  return (
    <section className={`pres${impressao ? ' pres--pdf' : ''}`} aria-labelledby={impressao ? undefined : 'pres-titulo'}>
      <header className="pres__topo">
        <Icon name="building" size={26} />
        <div>
          <h2 id={impressao ? undefined : 'pres-titulo'}>Resumo da proposta</h2>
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
              {entregaTexto && <li><Icon name="calendar" size={14} /> Entrega {entregaTexto}</li>}
            </ul>
          </div>
        </div>

        <ol className="pres__passos">
          <Passo n={1} titulo="Valor do imóvel" sub="preço de tabela" valor={brl(lido.valorOriginal)} />
          <Passo n={2} titulo="Descontos comerciais" sub="bônus e condições especiais" valor={lido.descontos.total ? `− ${brl(lido.descontos.total)}` : brl(0)} classe="pres__passo--desc" />
          <Passo n={3} titulo="Valor final do imóvel" sub="após os descontos" valor={brl(lido.descontos.valorFinal)} classe="pres__passo--final" />
          <li className="pres__passo pres__passo--recursos">
            <span className="pres__n">4</span>
            <div className="pres__rec">
              <b>Recursos que abatem o valor do imóvel</b>
              {recursos.length ? (
                <ul>
                  {recursos.map((l) => (
                    <li key={l.id}><Icon name={ICONE_RECURSO[l.tipo] || 'coin'} size={15} /> <span>{l.rotulo}</span> <em>{brl(l.valor)}</em></li>
                  ))}
                </ul>
              ) : <small>Nenhum recurso informado.</small>}
            </div>
            <div className="pres__total"><small>Total de recursos</small><strong>{brl(lido.recursos.total)}</strong></div>
          </li>
          <Passo n={5} titulo="Sua entrada" sub="valor final (3) − recursos (4) · pago à construtora" valor={brl(r.composicao.entrada)} classe="pres__passo--entrada" />
        </ol>

        <div className="pres__parc">
          <h3><Icon name="calendar" size={18} /> Como a construtora parcelou sua entrada</h3>
          {!ok ? (
            <ul className="pres__pend">{problemas.map((p) => <li key={p}>{p}</li>)}</ul>
          ) : (
            <div className="pres__parc-grade">
              <dl className="pres__lista">
                <div><dt>Sua entrada</dt><dd>{brl(r.composicao.entrada)}</dd></div>
                {sinais.map((x) => <div key={x.rotulo}><dt>{x.rotulo} <small>{dataBR(x.data)}</small></dt><dd>− {brl(x.valor)}</dd></div>)}
                {r.anuais.map((x) => <div key={x.data}><dt>Anual <small>{dataBR(x.data)}</small></dt><dd>− {brl(x.valor)}</dd></div>)}
                <div className="pres__lista-forte"><dt>Saldo a parcelar <small>entrada − sinais{r.anuais.length ? ' − anuais' : ''}</small></dt><dd>{brl(r.saldo)}</dd></div>
                <div><dt>Prazo</dt><dd>{r.quantidadeParcelas} parcelas mensais</dd></div>
                <div><dt>1ª parcela</dt><dd>{dataBR(r.datas.primeiraParcela)}</dd></div>
                <div><dt>Última parcela</dt><dd>{dataBR(r.datas.ultimaParcela)}</dd></div>
              </dl>
              {config.mostrarLinear && (
                <div className="pres__parcela">
                  <span>Parcela mensal <small>(com correção)</small></span>
                  <strong>{brl(r.linear.parcela)}</strong>
                  <em>Valor já com a correção de obra.</em>
                  {!impressao && <label className="pres__toggle">
                    <input type="checkbox" checked={semCorrecao} onChange={(e) => setSemCorrecao(e.target.checked)} /> Ver valor sem correção
                  </label>}
                  {semCorrecao && <p className="pres__sem">Sem correção: <b>{brl(r.linear.semCorrecao)}</b></p>}
                </div>
              )}
            </div>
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
