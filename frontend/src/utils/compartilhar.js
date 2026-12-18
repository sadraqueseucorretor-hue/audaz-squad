// Resumo do plano para compartilhar (WhatsApp / copiar). Só formata o que o motor financeiro,
// as regras da proposta e a análise de risco já calcularam — nenhuma conta nova aqui.
// *texto* = negrito no WhatsApp.

import { SITUACAO } from './analiseRisco.js';

const brl = (v) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const pct = (f) => (f == null ? '—' : `${(f * 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`);
const dataBR = (iso) => (iso ? iso.split('-').reverse().join('/') : '—');
const RESUMO_RISCO = {
  incompleta: 'Análise incompleta (faltam dados)',
  dentro: 'Sem pendências nas políticas do ranking (não é aprovação)',
  atencao: 'Atenção: indicadores próximos do limite',
  fora: 'Fora da política do ranking',
};

/** Link que abre uma versão do plano (rota do HashRouter). */
export function linkDoPlano(token, { origin, pathname } = window.location) {
  return `${origin}${pathname}#/plano/${token}`;
}

/**
 * @param p { s, r, lido, risco (de analisarRisco), rotuloRanking, mostrarLinear, mostrarEscalonado, link, atualizado, versao }
 */
export function resumoDoPlano({ s, r, lido, risco, rotuloRanking, mostrarLinear = true, mostrarEscalonado = !mostrarLinear, link, atualizado = false, versao }) {
  const L = [];
  const secao = (titulo) => { L.push('', `*${titulo}*`); };
  const item = (rot, val) => { if (val != null && val !== '' && val !== '—') L.push(`• ${rot}: ${val}`); };

  L.push(`*PLANO DE PAGAMENTO — AUDAZ*${atualizado ? ` (atualizado${versao ? ` · versão ${versao}` : ''})` : ''}`);

  secao('DADOS DO CLIENTE');
  item('Cliente', s.cliente || '—');
  item('Renda mensal', lido.renda != null ? brl(lido.renda) : '—');
  item('Ranking', rotuloRanking || '—');

  secao('EMPREENDIMENTO');
  item('Empreendimento', s.empreendimento || '—');
  item('Unidade', [s.unidade, s.bloco && `bloco ${s.bloco}`].filter(Boolean).join(' · ') || '—');
  item('Tipologia', s.tipologia || '—');
  item('Valor original', brl(lido.valorOriginal));
  if (lido.descontos.total) item('Descontos', `− ${brl(lido.descontos.total)}`);
  item('Valor final após descontos', brl(lido.descontos.valorFinal));

  secao('COMPOSIÇÃO FINANCEIRA');
  item('Financiamento', brl(lido.recursos.financiamento));
  if (lido.recursos.subsidios) item('Subsídios', brl(lido.recursos.subsidios));
  if (lido.recursos.fgts) item('FGTS', brl(lido.recursos.fgts));
  if (lido.recursos.outros) item('Outros recursos', brl(lido.recursos.outros));
  item('Entrada total', brl(r.composicao.entrada));
  item('Saldo restante da entrada', brl(r.saldo));

  secao('PLANO DE PAGAMENTO');
  r.sinais.forEach((x) => item(x.rotulo, `${brl(x.valor)} em ${dataBR(x.data)}`));
  (r.anuais || []).forEach((x) => item(`Anual de dez/${x.data.slice(0, 4)}`, `${brl(x.valor)} em ${dataBR(x.data)}`));
  if (r.ok) {
    item('Parcelas', `${r.quantidadeParcelas}x a partir de ${dataBR(r.datas.primeiraParcela)}`);
    if (mostrarLinear) item('Valor da parcela (linear)', brl(r.linear.parcela));
    if (mostrarEscalonado) item('Fluxo escalonado', r.escalonado.grupos.map((g) => `${g.de}–${g.ate}: ${brl(g.valor)}`).join(' | '));
  } else {
    L.push('• Plano incompleto: confira no link.');
  }

  if (risco) {
    secao('ANÁLISE DE RISCO');
    risco.indicadores.forEach((i) => item(i.rotulo, `${pct(i.valor)} (limite ${pct(i.limite)}) — ${SITUACAO[i.situacao]}`));
    if (risco.completo && mostrarEscalonado) item('Fluxos', `linear ${SITUACAO[risco.planos.linear].toLowerCase()} · escalonado ${SITUACAO[risco.planos.escalonado].toLowerCase()}`);
    item('Situação geral', RESUMO_RISCO[risco.resumo]);
    const alertas = risco.alertas.filter((a) => a.nivel !== 'info').slice(0, 5);
    if (alertas.length) {
      L.push('Pontos de atenção:');
      alertas.forEach((a) => L.push(`  - ${a.texto}`));
    }
  }

  if (link) L.push('', '*Plano completo:*', link);
  return L.join('\n');
}
