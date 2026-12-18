// Módulo de ANÁLISE DE RISCO do Simulador Audaz — separado do motor financeiro (motorFinanceiro.js).
// Recebe o resultado já calculado pelo motor e os dados do cliente, e só AVALIA: nunca altera valores
// da proposta. Não declara aprovação: é uma leitura indicativa das políticas do ranking.
//
// Indicadores:
//   • Pró-soluto = saldo parcelado com a construtora ÷ (valor final − descontos). Subsídio e FGTS não entram na base.
//   • Comprometimento com a construtora = parcela mensal da construtora ÷ renda.
//   • Comprometimento total = (parcela da construtora + parcela do financiamento + outras parcelas) ÷ renda.

export const RANKINGS = ['diamante', 'ouro', 'prata', 'bronze', 'aco', 'nao_elegivel'];

/** Políticas iniciais (tabela de referência). Percentuais em fração (0,20 = 20%). */
export const POLITICAS_PADRAO = {
  diamante: { rotulo: 'Diamante', proSoluto: 0.25, prazoMax: 84, comprometimentoTotal: 0.5, comprometimentoConstrutora: 0.2 },
  ouro: { rotulo: 'Ouro', proSoluto: 0.2, prazoMax: 84, comprometimentoTotal: 0.5, comprometimentoConstrutora: 0.2 },
  prata: { rotulo: 'Prata', proSoluto: 0.18, prazoMax: 84, comprometimentoTotal: 0.48, comprometimentoConstrutora: 0.18 },
  bronze: { rotulo: 'Bronze', proSoluto: 0.15, prazoMax: 84, comprometimentoTotal: 0.45, comprometimentoConstrutora: 0.15 },
  aco: { rotulo: 'Aço', proSoluto: 0.12, prazoMax: 84, comprometimentoTotal: 0.4, comprometimentoConstrutora: 0.1 },
  // Não elegível: não parcela pró-soluto.
  nao_elegivel: { rotulo: 'Não elegível', proSoluto: 0, prazoMax: 0, comprometimentoTotal: null, comprometimentoConstrutora: 0 },
};

/** "Atenção" a partir de 90% do limite oficial (configurável; não muda o limite). */
export const ATENCAO_PADRAO = 0.9;

export const SITUACAO = {
  dentro: 'DENTRO DO LIMITE',
  atencao: 'ATENÇÃO — PRÓXIMO DO LIMITE',
  fora: 'FORA DO LIMITE',
  sem_dados: 'DADOS INSUFICIENTES',
};

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const centavos = (v) => Math.round(v * 100) / 100;
const EPS = 1e-9;

/** Políticas efetivas: as padrão com o que o admin salvou por cima (config do site `analiseRisco`). */
export function politicasDoSite(site) {
  const salvas = site?.analiseRisco?.politicas || {};
  const politicas = Object.fromEntries(
    RANKINGS.map((k) => [k, { ...POLITICAS_PADRAO[k], ...(salvas[k] || {}), rotulo: POLITICAS_PADRAO[k].rotulo }]),
  );
  const a = Number(site?.analiseRisco?.atencao);
  return { politicas, atencao: a > 0 && a < 1 ? a : ATENCAO_PADRAO };
}

/** Situação de um indicador frente ao limite oficial e à faixa de atenção. */
export function situacao(valor, limite, atencao = ATENCAO_PADRAO) {
  if (valor == null || limite == null) return 'sem_dados';
  if (valor > limite + EPS) return 'fora';
  if (limite > 0 && valor >= limite * atencao - EPS) return 'atencao';
  return 'dentro';
}

function indicador({ chave, rotulo, valor, limite, base, usado, atencao, formula }) {
  const sit = situacao(valor, limite, atencao);
  return {
    chave,
    rotulo,
    formula,
    valor, // fração
    limite, // fração
    situacao: sit,
    margemPP: valor != null && limite != null ? (limite - valor) * 100 : null, // pontos percentuais
    // Margem em reais: quanto ainda cabe (negativo = quanto passou), quando há base para a conta.
    margemValor: valor != null && limite != null && base != null && usado != null ? centavos(limite * base - usado) : null,
  };
}

/**
 * Avalia a proposta.
 * @param financeiro  resultado de simular() (motor financeiro) — só leitura.
 * @param cliente     { ranking, renda, parcelaFinanciamento, outrasParcelas } (números; vazio = null)
 * @param config      { politicas, atencao } — de politicasDoSite()
 */
export function analisarRisco(financeiro, cliente, config = politicasDoSite()) {
  const { politicas, atencao } = config;
  const alertas = [];
  const politica = politicas[cliente?.ranking] || null;
  const renda = num(cliente?.renda) > 0 ? cliente.renda : null;
  const parcelaBanco = num(cliente?.parcelaFinanciamento);
  const outras = num(cliente?.outrasParcelas) ?? 0;

  const temProposta = Boolean(financeiro?.ok);
  const valorImovel = financeiro?.composicao?.valorImovel || null;
  const descontos = (financeiro?.composicao?.itens || []).filter((x) => x.desconto).reduce((s, x) => s + x.valor, 0);
  const baseProSoluto = valorImovel ? valorImovel - descontos : null;
  const proSoluto = temProposta ? financeiro.saldo : null;
  const parcelaConstrutora = temProposta ? financeiro.linear.parcela : null;
  const maiorEscalonada = temProposta ? Math.max(...financeiro.escalonado.grupos.map((g) => g.valor)) : null;
  const prazo = temProposta ? financeiro.quantidadeParcelas : null;
  const financiamento = (financeiro?.composicao?.itens || []).find((x) => /financiamento/i.test(x.rotulo))?.valor || 0;

  // ---- dados insuficientes ----
  if (!temProposta) alertas.push({ nivel: 'info', tipo: 'dados', texto: 'Complete a simulação financeira para analisar a proposta.' });
  if (!politica) alertas.push({ nivel: 'info', tipo: 'dados', texto: 'Escolha o ranking do cliente.' });
  if (!renda) alertas.push({ nivel: 'info', tipo: 'dados', texto: 'Informe a renda do cliente para calcular os comprometimentos.' });
  const faltaParcelaBanco = financiamento > 0 && parcelaBanco == null;
  if (faltaParcelaBanco) {
    alertas.push({ nivel: 'info', tipo: 'dados', texto: 'Informe a parcela do financiamento bancário para calcular o comprometimento total.' });
  }

  const pct = politica || {};
  const indicadores = [
    indicador({
      chave: 'proSoluto',
      rotulo: 'Pró-soluto',
      formula: 'saldo parcelado com a construtora ÷ (valor final − descontos)',
      valor: proSoluto != null && baseProSoluto > 0 ? proSoluto / baseProSoluto : null,
      limite: politica ? pct.proSoluto : null,
      base: baseProSoluto > 0 ? baseProSoluto : null,
      usado: proSoluto,
      atencao,
    }),
    indicador({
      chave: 'total',
      rotulo: 'Comprometimento total',
      formula: '(parcela construtora + financiamento + outras parcelas) ÷ renda',
      valor: renda && parcelaConstrutora != null && !faltaParcelaBanco ? (parcelaConstrutora + (parcelaBanco ?? 0) + outras) / renda : null,
      limite: politica ? pct.comprometimentoTotal : null,
      base: renda,
      usado: parcelaConstrutora != null ? parcelaConstrutora + (parcelaBanco ?? 0) + outras : null,
      atencao,
    }),
    indicador({
      chave: 'construtora',
      rotulo: 'Comprometimento com a construtora',
      formula: 'parcela mensal da construtora ÷ renda',
      valor: renda && parcelaConstrutora != null ? parcelaConstrutora / renda : null,
      limite: politica ? pct.comprometimentoConstrutora : null,
      base: renda,
      usado: parcelaConstrutora,
      atencao,
    }),
  ];

  // ---- alertas da política ----
  if (politica && temProposta) {
    if (cliente.ranking === 'nao_elegivel' && proSoluto > 0) {
      alertas.push({ nivel: 'alto', tipo: 'ranking', texto: 'Cliente não elegível: a política não permite parcelar pró-soluto, mas o plano tem saldo parcelado.' });
    }
    if (prazo > pct.prazoMax && cliente.ranking !== 'nao_elegivel') {
      alertas.push({ nivel: 'alto', tipo: 'prazo', texto: `Prazo de ${prazo}x acima do máximo do ranking ${pct.rotulo} (${pct.prazoMax}x).` });
    }
    const [ps, total, constr] = indicadores;
    if (ps.situacao === 'fora' && cliente.ranking !== 'nao_elegivel') {
      alertas.push({ nivel: 'alto', tipo: 'proSoluto', texto: `Pró-soluto de ${fmtPct(ps.valor)} acima da política do ranking ${pct.rotulo} (${fmtPct(ps.limite)}).` });
    }
    const incompativel = cliente.ranking === 'nao_elegivel' ? proSoluto > 0 : prazo > pct.prazoMax || ps.situacao === 'fora';
    if (incompativel) {
      alertas.push({ nivel: 'alto', tipo: 'ranking', texto: `Plano incompatível com o ranking ${pct.rotulo}: ajuste o prazo ou o pró-soluto.` });
    }
    for (const ind of [total, constr]) {
      if (ind.situacao === 'fora') alertas.push({ nivel: 'alto', tipo: 'limite', texto: `${ind.rotulo} de ${fmtPct(ind.valor)} acima do limite de ${fmtPct(ind.limite)}.` });
      if (ind.situacao === 'atencao') alertas.push({ nivel: 'medio', tipo: 'atencao', texto: `${ind.rotulo} de ${fmtPct(ind.valor)}, próximo do limite de ${fmtPct(ind.limite)} (margem de ${fmtPP(ind.margemPP)}).` });
    }
    if (ps.situacao === 'atencao') alertas.push({ nivel: 'medio', tipo: 'atencao', texto: `Pró-soluto de ${fmtPct(ps.valor)}, próximo do limite de ${fmtPct(ps.limite)}.` });
    // Fluxo escalonado: a maior faixa é o mês mais pesado para o cliente.
    if (renda && maiorEscalonada != null && cliente.ranking !== 'nao_elegivel') {
      if (maiorEscalonada / renda > pct.comprometimentoConstrutora + EPS) {
        alertas.push({ nivel: 'medio', tipo: 'escalonado', texto: `No fluxo escalonado, a maior faixa (${fmtBRL(maiorEscalonada)}) compromete ${fmtPct(maiorEscalonada / renda)} da renda com a construtora, acima do limite de ${fmtPct(pct.comprometimentoConstrutora)}.` });
      }
      const totalEsc = (maiorEscalonada + (parcelaBanco ?? 0) + outras) / renda;
      if (!faltaParcelaBanco && totalEsc > pct.comprometimentoTotal + EPS) {
        alertas.push({ nivel: 'medio', tipo: 'escalonado', texto: `No fluxo escalonado, o comprometimento total chega a ${fmtPct(totalEsc)} da renda na maior faixa, acima do limite de ${fmtPct(pct.comprometimentoTotal)}.` });
      }
    }
  }

  const completo = temProposta && politica && renda && !faltaParcelaBanco;
  return {
    ranking: cliente?.ranking || null,
    politica,
    atencao,
    indicadores,
    alertas,
    completo,
    // Nunca "aprovado": no máximo, sem pendências nas políticas — a decisão é da análise de crédito.
    resumo: !completo ? 'incompleta'
      : alertas.some((a) => a.nivel === 'alto') ? 'fora'
        : alertas.some((a) => a.nivel === 'medio') ? 'atencao' : 'dentro',
  };
}

const fmtPct = (f) => `${(f * 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
const fmtPP = (pp) => `${pp.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} p.p.`;
const fmtBRL = (v) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export { fmtPct, fmtPP };
