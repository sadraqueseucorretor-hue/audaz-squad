import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import SmartImage from './SmartImage.jsx';
import { fmtPct } from '../utils/analiseRisco.js';
import { dadosDaProposta } from '../utils/propostaPDF.js';
import '../styles/proposta-pdf.css';

// Proposta Comercial em A4 (retrato, uma página). A mesma folha aparece na pré-visualização e na impressão
// (texto e vetores — o navegador gera o PDF em "Salvar como PDF"). Só exibe o que o simulador já calculou.

const brl = (v) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dataBR = (iso) => (iso ? iso.split('-').reverse().join('/') : '—');
const pct = (f) => (f == null ? '—' : `${(f * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`);
const INDICADOR = { proSoluto: 'Pró-soluto', total: 'Comprometimento total da renda', construtora: 'Parcela da construtora na renda' };
const CHAVE_CORRETOR = 'audaz-corretor-v1';
const AVISO = 'IMPORTANTE — SIMULAÇÃO COMERCIAL: Este documento possui caráter exclusivamente informativo e representa uma simulação preliminar de condições comerciais e financeiras. Os valores, descontos, subsídios, financiamento e condições de pagamento estão sujeitos à confirmação pela construtora, instituição financeira e órgãos competentes, bem como à análise cadastral e de crédito. Este documento não representa aprovação de crédito, garantia de financiamento, reserva de unidade ou promessa de compra e venda. Qualquer negociação ou reserva dependerá da formalização dos instrumentos próprios e da confirmação das condições vigentes.';

function lerCorretor() {
  try { return localStorage.getItem(CHAVE_CORRETOR) || ''; } catch { return ''; }
}

export default function PropostaPDF({
  s, r, lido, analise, rotuloRanking, foto, entregaTexto, comEscalonado, mostrarLinear, sugestao, rotuloAto,
  site, numero, aberta, onFechar,
}) {
  const [corretor, setCorretor] = useState(lerCorretor);
  const [escala, setEscala] = useState(1);
  const folha = useRef(null);
  const conteudo = useRef(null);
  const d = useMemo(() => dadosDaProposta({ r, lido }), [r, lido]);
  const emitida = useMemo(() => new Date(), [aberta]); // eslint-disable-line react-hooks/exhaustive-deps
  const a = analise;
  const etapas = d.sinais.length + d.anuais.length + (d.sinalCom ? 1 : 0);

  useEffect(() => {
    try { localStorage.setItem(CHAVE_CORRETOR, corretor); } catch { /* navegador sem armazenamento */ }
  }, [corretor]);

  // Uma página: se o conteúdo passar da altura útil da folha, reduz tudo por igual (zoom) até caber.
  const caber = useCallback(() => {
    const f = folha.current;
    const c = conteudo.current;
    if (!f || !c) return;
    const cs = getComputedStyle(f);
    const util = f.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    c.style.zoom = '1';
    const natural = c.scrollHeight;
    c.style.zoom = natural > util ? String(Math.floor((util / natural) * 1000) / 1000) : '1';
  }, []);
  useLayoutEffect(caber);
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined' || !conteudo.current) return undefined;
    const obs = new ResizeObserver(() => caber());
    obs.observe(conteudo.current);
    document.fonts?.ready.then(caber);
    return () => obs.disconnect();
  }, [caber]);

  // Pré-visualização: a folha inteira cabe na largura da tela.
  useEffect(() => {
    if (!aberta) return undefined;
    const medir = () => setEscala(Math.min(1, (window.innerWidth - 32) / (folha.current?.offsetWidth || 794)));
    medir();
    const tecla = (e) => e.key === 'Escape' && onFechar();
    window.addEventListener('resize', medir);
    window.addEventListener('keydown', tecla);
    return () => { window.removeEventListener('resize', medir); window.removeEventListener('keydown', tecla); };
  }, [aberta, onFechar]);

  const emissao = `${emitida.toLocaleDateString('pt-BR')} às ${emitida.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
  const unidade = [s.unidade && ['Unidade', s.unidade], s.bloco && ['Bloco', s.bloco], s.tipologia && ['Tipologia', s.tipologia],
    s.area && ['Área privativa', `${s.area} m²`], entregaTexto && ['Previsão de entrega', entregaTexto]].filter(Boolean);

  return (
    <div className={`ppdf${aberta ? ' ppdf--aberta' : ''}`} role={aberta ? 'dialog' : undefined} aria-modal={aberta || undefined} aria-label="Pré-visualização da proposta" aria-hidden={!aberta}>
      {aberta && (
        <div className="ppdf__barra">
          <div className="ppdf__barra-tit">
            <strong>Pré-visualização da proposta</strong>
            <span>A4 retrato · 1 página · na impressão, escolha “Salvar como PDF”</span>
          </div>
          <label className="ppdf__corretor">
            <span>Corretor responsável</span>
            <input value={corretor} onChange={(e) => setCorretor(e.target.value)} placeholder="Nome para a assinatura" />
          </label>
          <button type="button" className="btn btn--primary" onClick={() => window.print()}><Icon name="download" size={17} /> Imprimir / Salvar PDF</button>
          <button type="button" className="ppdf__fechar" aria-label="Fechar" onClick={onFechar}><Icon name="close" size={18} /></button>
        </div>
      )}

      <div className="ppdf__palco" style={aberta ? { height: `calc(297mm * ${escala} + 32px)` } : undefined}>
        <article ref={folha} className="ppdf__folha" style={aberta ? { transform: `scale(${escala})` } : undefined}>
          <div ref={conteudo} className={`ppdf__conteudo${etapas > 5 ? ' ppdf--denso' : ''}`}>
            <header className="ppdf__topo">
              <div className="ppdf__logo">
                {site?.logoUrl ? <img src={site.logoUrl} alt={site.marca || 'Audaz Squad'} /> : <b>AUDAZ<span>SQUAD</span></b>}
              </div>
              <div className="ppdf__titulo">
                <h1>Proposta Comercial</h1>
                <p>Aquisição de imóvel</p>
              </div>
              <dl className="ppdf__num">
                <div><dt>Proposta Nº</dt><dd>{numero}</dd></div>
                <div><dt>Emitida em</dt><dd>{emissao}</dd></div>
              </dl>
            </header>

            <section className="ppdf__cliente">
              <div className="ppdf__cliente-nome"><small>Cliente</small><strong>{s.cliente || '—'}</strong></div>
              <div><small>Data da simulação</small><b>{dataBR(s.dataSimulacao)}</b></div>
              {rotuloRanking && <div><small>Ranking</small><b className={`ppdf__ranking ppdf__ranking--${s.ranking}`}>{rotuloRanking}</b></div>}
            </section>

            <section className="ppdf__imovel">
              {foto && <div className="ppdf__foto"><SmartImage src={foto} alt={s.empreendimento} largura={480} /></div>}
              <div>
                <small className="ppdf__rotulo">Imóvel</small>
                <h2>{s.empreendimento || '—'}</h2>
                <dl>{unidade.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
              </div>
            </section>

            <section className="ppdf__valores" aria-label="Resumo financeiro">
              <div><small>1 · Valor de tabela</small><strong>{brl(d.valorTabela)}</strong></div>
              <div className="ppdf__valores--desc"><small>2 · Descontos comerciais</small><strong>{d.descontos ? `− ${brl(d.descontos)}` : brl(0)}</strong></div>
              <div className="ppdf__valores--final"><small>3 · Valor final do imóvel</small><strong>{brl(d.valorFinal)}</strong></div>
            </section>

            <div className="ppdf__colunas">
              <section className="ppdf__bloco">
                <h3>Composição do pagamento</h3>
                <table className="ppdf__tabela">
                  <thead><tr><th>Recurso</th><th>% do valor final</th><th>Valor</th></tr></thead>
                  <tbody>
                    {d.recursos.length ? d.recursos.map((x) => (
                      <tr key={x.id}><td>{x.rotulo}</td><td>{pct(x.fracao)}</td><td>{brl(x.valor)}</td></tr>
                    )) : <tr><td colSpan={3}>Nenhum recurso informado.</td></tr>}
                  </tbody>
                  <tfoot><tr><td>Total de recursos</td><td>{pct(d.fracaoRecursos)}</td><td>{brl(d.totalRecursos)}</td></tr></tfoot>
                </table>
                <p className="ppdf__conta">
                  <span>Valor final<b>{brl(d.valorFinal)}</b></span><i>−</i>
                  <span>Recursos<b>{brl(d.totalRecursos)}</b></span><i>=</i>
                  <span>Entrada<b>{brl(d.entrada)}</b></span>
                </p>
                <div className="ppdf__entrada">
                  <div><small>Sua entrada</small><span>{pct(d.fracaoEntrada)} do valor final · paga à construtora</span></div>
                  <strong>{brl(d.entrada)}</strong>
                </div>
              </section>

              <section className="ppdf__bloco ppdf__plano">
                <h3>Plano de pagamento da entrada</h3>
                <table className="ppdf__tabela">
                  <thead><tr><th>Descrição</th><th>Vencimento</th><th>Valor</th></tr></thead>
                  <tbody>
                    {d.sinais.map((x) => <tr key={`s${x.rotulo}${x.data}`}><td>{x.rotulo}</td><td>{dataBR(x.data)}</td><td>{brl(x.valor)}</td></tr>)}
                    {d.anuais.map((x) => <tr key={`a${x.data}`}><td>{x.rotulo}</td><td>{dataBR(x.data)}</td><td>{brl(x.valor)}</td></tr>)}
                    {d.sinalCom && (
                      <tr><td>Sinal com · {d.sinalCom.vezes}x de {brl(d.sinalCom.parcelas[0].valor)}</td><td>{dataBR(d.sinalCom.parcelas[0].data)} a {dataBR(d.sinalCom.parcelas.at(-1).data)}</td><td>{brl(d.sinalCom.valor)}</td></tr>
                    )}
                  </tbody>
                  <tfoot>
                    <tr><td colSpan={2}>Total dos sinais</td><td>{brl(d.totalSinais)}</td></tr>
                    {d.totalAnuais > 0 && <tr><td colSpan={2}>Total das anuais</td><td>{brl(d.totalAnuais)}</td></tr>}
                    {d.sinalCom && <tr><td colSpan={2}>Sinal com (parcelas fixas)</td><td>{brl(d.totalSinalCom)}</td></tr>}
                    <tr className="ppdf__saldo"><td colSpan={2}>Saldo a parcelar</td><td>{brl(d.saldo)}</td></tr>
                  </tfoot>
                </table>
                <div className="ppdf__parcela">
                  {mostrarLinear ? (
                    <>
                      <small>{d.parcelas} parcelas mensais de</small>
                      <strong>{brl(d.parcela)}</strong>
                      <span>Valores já corrigidos (correção de obra)</span>
                    </>
                  ) : (
                    <>
                      <small>{d.parcelas} parcelas mensais · plano escalonado</small>
                      <span>Valores já corrigidos (correção de obra)</span>
                    </>
                  )}
                  <p>1ª parcela: <b>{dataBR(d.primeiraParcela)}</b>{d.ultimaParcela && <> · Última parcela: <b>{dataBR(d.ultimaParcela)}</b></>}</p>
                  {comEscalonado && (
                    <ul className="ppdf__faixas">{r.escalonado.grupos.map((g) => <li key={g.de}>{g.de}ª–{g.ate}ª <b>{brl(g.valor)}</b></li>)}</ul>
                  )}
                </div>
              </section>
            </div>

            <section className="ppdf__resumo" aria-label="Resumo da entrada">
              <div className="ppdf__resumo--total"><small>Total da entrada</small><strong>{brl(d.entrada)}</strong></div>
              <i>=</i>
              <div><small>Total pago nos sinais</small><strong>{brl(d.totalSinais)}</strong></div>
              {d.totalAnuais > 0 && <><i>+</i><div><small>Total das anuais</small><strong>{brl(d.totalAnuais)}</strong></div></>}
              {d.sinalCom && <><i>+</i><div><small>Sinal com ({d.sinalCom.vezes}x)</small><strong>{brl(d.totalSinalCom)}</strong></div></>}
              <i>+</i>
              <div><small>Saldo parcelado ({d.parcelas}x)</small><strong>{brl(d.saldo)}</strong></div>
            </section>

            <section className={`ppdf__risco ppdf__risco--${a.completo ? a.resumo : 'incompleta'}`}>
              <div className="ppdf__risco-tit">
                <b>Análise de viabilidade</b>
                <span>{a.completo ? (a.resumo === 'dentro' ? 'Dentro da política' : 'Fora da política') : 'Faltam dados'}</span>
                <small>Estimativa pela política do ranking — não é aprovação bancária.</small>
              </div>
              {a.completo && a.indicadores.map((i) => (
                <div key={i.chave} className={`ppdf__ind ppdf__ind--${i.situacao}`}>
                  <small>{INDICADOR[i.chave] || i.rotulo}</small>
                  <b>{i.valor != null ? fmtPct(i.valor) : '—'} <span>{i.situacao === 'fora' ? '✕' : '✓'}</span></b>
                  <em>limite: até {i.limite != null ? fmtPct(i.limite) : '—'}</em>
                </div>
              ))}
              {!a.completo && <p className="ppdf__falta">{a.alertas.filter((x) => x.nivel === 'info').map((x) => x.texto).join(' ') || 'Informe ranking, renda e parcela do financiamento para a análise.'}</p>}
              {a.completo && a.alertas.some((x) => x.nivel === 'alto') && (
                <ul className="ppdf__alertas">{a.alertas.filter((x) => x.nivel === 'alto').slice(0, 3).map((x) => <li key={x.texto}>{x.texto}</li>)}</ul>
              )}
              {a.completo && a.resumo !== 'dentro' && sugestao && !sugestao.motivo && (
                <p className="ppdf__sugestao">Para enquadrar na política: <b>+ {brl(sugestao.adicional)} de sinal</b> ({rotuloAto} de {brl(sugestao.atoNovo)}, parcela de {brl(sugestao.parcela)}).</p>
              )}
            </section>

            <p className="ppdf__aviso">{AVISO}</p>

            <section className="ppdf__assinaturas">
              <div><span className="ppdf__linha" /><b>{s.cliente || ' '}</b><small>Assinatura do cliente</small></div>
              <div><span className="ppdf__linha" /><b>{corretor || ' '}</b><small>Assinatura do corretor responsável</small></div>
            </section>
            <p className="ppdf__ciencia">As assinaturas representam ciência da simulação e não substituem instrumentos contratuais próprios.</p>

            <footer className="ppdf__rodape">
              <span>{site?.marca || 'Audaz Squad'} · Proposta Nº {numero}</span>
              <span>Emitida em {emissao}</span>
            </footer>
          </div>
        </article>
      </div>
    </div>
  );
}
