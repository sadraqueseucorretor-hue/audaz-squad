// Proposta Comercial (PDF A4): organiza para o documento o que o motor financeiro, as regras da proposta
// e a análise de risco já calcularam. Nenhuma fórmula nova — só somas de exibição e a conferência dos totais.

const centavos = (v) => Math.round((Number(v) || 0) * 100) / 100;
const somar = (xs) => centavos(xs.reduce((t, x) => t + (Number(x.valor) || 0), 0));
const fracao = (parte, todo) => (todo > 0 ? parte / todo : null);
const doisDigitos = (n) => String(n).padStart(2, '0');

/** Número da proposta: do plano compartilhado (token + versão) ou da data e hora de emissão. */
export function numeroDaProposta({ token, versao, agora = new Date() } = {}) {
  if (token) {
    const base = String(token).replace(/[^a-z0-9]/gi, '').slice(0, 6).toUpperCase();
    return `AZ-${base}${versao ? `-V${versao}` : ''}`;
  }
  const d = agora;
  return `AZ-${String(d.getFullYear()).slice(2)}${doisDigitos(d.getMonth() + 1)}${doisDigitos(d.getDate())}-${doisDigitos(d.getHours())}${doisDigitos(d.getMinutes())}`;
}

/**
 * @param r     resultado de simular()
 * @param lido  { valorOriginal, descontos (comporDescontos), recursos (comporRecursos) }
 */
export function dadosDaProposta({ r, lido }) {
  const valorFinal = lido.descontos.valorFinal;
  const entrada = r.composicao.entrada;
  // recursos zerados não aparecem (mesma regra do resumo da tela)
  const recursos = lido.recursos.linhas
    .filter((l) => l.valor)
    .map((l) => ({ id: l.id, rotulo: l.rotulo, tipo: l.tipo, valor: l.valor, fracao: fracao(l.valor, valorFinal) }));
  const sinais = r.sinais.filter((x) => x.valor).map((x) => ({ rotulo: x.rotulo, data: x.data, valor: x.valor }));
  const anuais = (r.anuais || []).filter((x) => x.valor).map((x) => ({ rotulo: x.rotulo || 'Anual', data: x.data, valor: x.valor }));
  const totalSinais = somar(sinais);
  const totalAnuais = somar(anuais);
  const sinalCom = r.sinalCom || null;
  const totalSinalCom = sinalCom ? sinalCom.valor : 0;
  return {
    valorTabela: lido.valorOriginal,
    descontos: lido.descontos.total,
    valorFinal,
    recursos,
    totalRecursos: lido.recursos.total,
    fracaoRecursos: fracao(lido.recursos.total, valorFinal),
    entrada,
    fracaoEntrada: fracao(entrada, valorFinal),
    sinais,
    anuais,
    totalSinais,
    totalAnuais,
    sinalCom,
    totalSinalCom,
    saldo: r.saldo,
    parcelas: r.quantidadeParcelas,
    parcela: r.linear.parcela,
    parcelaSemCorrecao: r.linear.semCorrecao,
    primeiraParcela: r.datas.primeiraParcela,
    ultimaParcela: r.datas.ultimaParcela,
    // os totais do documento precisam fechar com o que o motor calculou
    conferencia: {
      valorFinal: centavos(lido.valorOriginal - lido.descontos.total) === centavos(valorFinal),
      entrada: centavos(valorFinal - lido.recursos.total) === centavos(entrada),
      plano: centavos(totalSinais + totalAnuais + totalSinalCom + r.saldo) === centavos(entrada),
    },
  };
}
