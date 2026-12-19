// Resumo do plano para compartilhar (WhatsApp / copiar): curto e didático. Só formata o que o motor
// financeiro, as regras da proposta e a análise de risco já calcularam — nenhuma conta nova aqui.
// *texto* = negrito no WhatsApp.

const brl = (v) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const pct = (f) => (f == null ? '—' : `${(f * 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`);
const pctCurto = (f) => (f == null ? '—' : `${(f * 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`);
const dataBR = (iso) => (iso ? iso.split('-').reverse().join('/') : '—');
const CURTO = { proSoluto: 'Pró-soluto', total: 'Comprometimento total', construtora: 'Construtora' };

/** Link que abre uma versão do plano (rota do HashRouter). */
export function linkDoPlano(token, { origin, pathname } = window.location) {
  return `${origin}${pathname}#/plano/${token}`;
}

/**
 * @param p { s, r, lido, risco (de analisarRisco), rotuloRanking, mostrarLinear, mostrarEscalonado,
 *            sugestaoSinal (de sinalNecessario), link, atualizado, versao }
 */
export function resumoDoPlano({
  s, r, lido, risco, rotuloRanking, mostrarLinear = true, mostrarEscalonado = !mostrarLinear,
  sugestaoSinal = null, link, atualizado = false, versao,
}) {
  const L = [];
  const juntar = (...partes) => partes.filter(Boolean).join(' · ');

  L.push(`*PLANO DE PAGAMENTO · AUDAZ*${atualizado && versao ? ` (versão ${versao})` : ''}`, '');

  // quem e o quê
  L.push(juntar(s.cliente ? `*${s.cliente}*` : '*Cliente*', lido.renda != null && `renda ${brl(lido.renda)}`, rotuloRanking));
  const unidade = juntar(s.unidade, s.tipologia);
  L.push(juntar(s.empreendimento || 'Empreendimento', unidade));
  L.push('');

  // valores
  L.push(`Imóvel: ${brl(lido.valorOriginal)}${lido.descontos.total ? ` → *${brl(lido.descontos.valorFinal)}* com descontos` : ''}`);
  const recursos = [
    lido.recursos.financiamento && `Financiamento ${brl(lido.recursos.financiamento)}`,
    lido.recursos.subsidios && `Subsídios ${brl(lido.recursos.subsidios)}`,
    lido.recursos.fgts && `FGTS ${brl(lido.recursos.fgts)}`,
    lido.recursos.outros && `Outros ${brl(lido.recursos.outros)}`,
  ].filter(Boolean);
  if (recursos.length) L.push(recursos.join(' + '));
  L.push(`Entrada: *${brl(r.composicao.entrada)}*`);
  L.push('');

  // como paga a entrada
  r.sinais.forEach((x) => L.push(`${x.rotulo}: ${brl(x.valor)} (${dataBR(x.data)})`));
  (r.anuais || []).forEach((x) => L.push(`Anual: ${brl(x.valor)} (${dataBR(x.data)})`));
  if (r.sinalCom) L.push(`Sinal com: ${r.sinalCom.vezes}x de ${brl(r.sinalCom.parcelas[0].valor)} (${dataBR(r.sinalCom.parcelas[0].data)} a ${dataBR(r.sinalCom.parcelas.at(-1).data)})`);
  if (r.ok) {
    if (mostrarLinear) L.push(`*${r.quantidadeParcelas}x de ${brl(r.linear.parcela)}* a partir de ${dataBR(r.datas.primeiraParcela)}`);
    if (mostrarEscalonado) L.push(`Escalonado: ${r.escalonado.grupos.map((g) => `${g.de}–${g.ate} ${brl(g.valor)}`).join(' | ')}`);
  } else {
    L.push('Parcelamento incompleto: confira no link.');
  }

  // risco
  if (risco) {
    L.push('');
    if (!risco.completo) {
      L.push('Risco: faltam dados para analisar (confira ranking, renda e parcela do financiamento).');
    } else {
      const dentro = risco.resumo === 'dentro';
      L.push(`${dentro ? '✅' : '❌'} *${dentro ? 'DENTRO DA POLÍTICA' : 'FORA DA POLÍTICA'}*${rotuloRanking ? ` (${rotuloRanking})` : ''}`);
      risco.indicadores.forEach((i) => {
        L.push(`${i.situacao === 'fora' ? '❌' : '✅'} ${CURTO[i.chave] || i.rotulo}: ${pct(i.valor)} (até ${pctCurto(i.limite)})`);
      });
      if (mostrarEscalonado) L.push(`${risco.planos.escalonado === 'fora' ? '❌' : '✅'} Escalonado: ${risco.planos.escalonado === 'fora' ? 'fora' : 'dentro'}`);
      if (!dentro && sugestaoSinal) {
        L.push(sugestaoSinal.motivo
          ? `👉 ${sugestaoSinal.motivo}`
          : `👉 *Para entrar: + ${brl(sugestaoSinal.adicional)} de sinal* (ato de ${brl(sugestaoSinal.atoNovo)}, parcela de ${brl(sugestaoSinal.parcela)})`);
      }
      if (dentro) L.push('_Não é aprovação de crédito._');
    }
  }

  if (link) L.push('', `🔗 Plano completo: ${link}`);
  return L.join('\n');
}
