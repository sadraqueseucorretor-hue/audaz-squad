// Módulo de ANÁLISE DE RISCO do Simulador Audaz — separado do motor financeiro (motorFinanceiro.js).
// Recebe o resultado já calculado pelo motor e os dados do cliente, e só AVALIA: nunca altera valores
// da proposta. Não declara aprovação: é uma leitura indicativa das políticas do ranking.
// Nenhum valor intermediário é arredondado: o arredondamento é só na apresentação (2 casas).
//
// Indicadores (fluxo linear):
//   • Pró-soluto (padrão, como o simulador de referência) = saldo parcelado corrigido até o mês anterior
//     à 1ª parcela (carência) ÷ (valor final − descontos). Confere com a referência nos dois cenários:
//     20.809,84 × 1,005 ÷ 210.600 = 9,93% e 18.000 × 1,015^14 ÷ 273.300 = 8,11%.
//     As anuais (balões) também são pró-soluto: entram de volta no numerador para não mudarem o indicador.
//     Outras bases (sem a correção) podem ser escolhidas no admin.
//   • Comprometimento com a construtora = parcela mensal da construtora ÷ renda. Com sinal com, vale o pior
//     mês: a maior entre a parcela mensal e a parcela do sinal com (que vence nos primeiros meses do prazo).
//   • Comprometimento total = (parcela da construtora + parcela do financiamento + outras parcelas) ÷ renda.
// Fluxo escalonado: os dois comprometimentos são calculados para cada faixa, separadamente.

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

/** Base (denominador) do pró-soluto. */
export const BASES_PRO_SOLUTO = {
  referencia: 'valor final − descontos, com o saldo corrigido até a 1ª parcela (simulador de referência)',
  menos_ato: 'valor final − descontos − sinal no ato',
  valor_descontos: 'valor final − descontos',
};
export const BASE_PADRAO = 'referencia';
// 'menos_sinais' era o padrão anterior (uma aproximação da referência): passa a usar a fórmula da referência.
const BASE_ANTIGA = { menos_sinais: 'referencia' };

export const SITUACAO = {
  dentro: 'DENTRO DO LIMITE',
  fora: 'FORA DO LIMITE',
  sem_dados: 'DADOS INSUFICIENTES',
};
const GRAVIDADE = { sem_dados: -1, dentro: 0, fora: 2 };
const pior = (lista) => lista.reduce((a, b) => (GRAVIDADE[b] > GRAVIDADE[a] ? b : a), 'dentro');

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const EPS = 1e-9;

/** Políticas efetivas: as padrão com o que o admin salvou por cima (config do site `analiseRisco`). */
export function politicasDoSite(site) {
  const salvas = site?.analiseRisco?.politicas || {};
  const politicas = Object.fromEntries(
    RANKINGS.map((k) => [k, { ...POLITICAS_PADRAO[k], ...(salvas[k] || {}), rotulo: POLITICAS_PADRAO[k].rotulo }]),
  );
  const salva = site?.analiseRisco?.baseProSoluto;
  const base = BASE_ANTIGA[salva] || salva;
  return {
    politicas,
    baseProSoluto: BASES_PRO_SOLUTO[base] ? base : BASE_PADRAO,
  };
}

/** Situação de um indicador: passou do limite oficial → fora (vermelho); até o limite → dentro (verde). */
export function situacao(valor, limite) {
  if (valor == null || limite == null) return 'sem_dados';
  return valor > limite + EPS ? 'fora' : 'dentro';
}

/** Indicador com a memória de cálculo completa (entradas, numerador, denominador, resultado sem arredondar). */
function indicador({ chave, rotulo, formula, entradas, numerador, denominador, limite, margemRotulo }) {
  const valor = numerador != null && denominador > 0 ? numerador / denominador : null;
  return {
    chave,
    rotulo,
    formula,
    entradas, // [[rótulo, valor em R$]]
    numerador,
    denominador,
    valor, // fração, sem arredondar
    limite, // fração
    situacao: situacao(valor, limite),
    margemPP: valor != null && limite != null ? (limite - valor) * 100 : null, // pontos percentuais
    // Margem em reais: quanto ainda cabe no numerador (negativo = quanto passou).
    margemValor: valor != null && limite != null ? limite * denominador - numerador : null,
    margemRotulo,
  };
}

const mesAno = (iso) => {
  if (!iso) return '';
  const m = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  return `${m[Number(iso.slice(5, 7)) - 1]}/${iso.slice(0, 4)}`;
};

/**
 * Avalia a proposta.
 * @param financeiro  resultado de simular() (motor financeiro) — só leitura.
 * @param cliente     { ranking, renda, parcelaFinanciamento, outrasParcelas } (números; vazio = null)
 * @param config      { politicas, baseProSoluto } — de politicasDoSite()
 */
export function analisarRisco(financeiro, cliente, config = politicasDoSite()) {
  const { politicas } = config;
  const baseProSoluto = config.baseProSoluto || BASE_PADRAO;
  const alertas = [];
  const politica = politicas[cliente?.ranking] || null;
  const naoElegivel = cliente?.ranking === 'nao_elegivel';
  const renda = num(cliente?.renda) > 0 ? cliente.renda : null;
  const parcelaBanco = num(cliente?.parcelaFinanciamento);
  const outras = num(cliente?.outrasParcelas) ?? 0;

  const temProposta = Boolean(financeiro?.ok);
  const itens = financeiro?.composicao?.itens || [];
  const valorImovel = financeiro?.composicao?.valorImovel || null;
  const descontos = itens.filter((x) => x.desconto).reduce((s, x) => s + x.valor, 0);
  const sinalAto = financeiro?.sinais?.[0]?.valor || 0;
  const abateSinais = baseProSoluto === 'menos_ato' ? sinalAto : 0;
  // referência: o saldo entra corrigido pela carência (do mês da simulação até o mês anterior à 1ª parcela)
  const fatorCarencia = baseProSoluto === 'referencia' ? (financeiro?.linear?.fatorCarencia || 1) : 1;
  // anuais (balões) abatem o saldo parcelado, mas continuam sendo pró-soluto: não alteram o indicador
  const totalAnuais = (financeiro?.anuais || []).reduce((s, x) => s + (Number(x.valor) || 0), 0);
  const saldoParcelado = temProposta ? financeiro.saldo : null;
  const proSoluto = temProposta ? (financeiro.saldo + totalAnuais) * fatorCarencia : null;
  // sinal com: sai do saldo (já reduz o pró-soluto) e as parcelas dele contam na renda nos meses em que vencem
  const sinalCom = temProposta ? financeiro.sinalCom || null : null;
  const parcelaMensal = temProposta ? financeiro.linear.parcela : null;
  const parcelaConstrutora = temProposta ? Math.max(parcelaMensal, sinalCom?.maiorParcela || 0) : null;
  const rotuloConstrutora = sinalCom ? 'Maior parcela com a construtora (mensal ou sinal com)' : 'Parcela linear da construtora';
  const entradasSinalCom = sinalCom ? [['Parcela linear da construtora', parcelaMensal], ['Parcela do sinal com', sinalCom.maiorParcela]] : [];
  const prazo = temProposta ? financeiro.quantidadeParcelas + (sinalCom?.vezes || 0) : null;
  // pelo tipo do recurso (renomear no admin não muda a regra); sem tipo, pelo nome (simulações antigas)
  const ehFinanciamento = (x) => (x.tipo ? x.tipo === 'financiamento' : /financiamento/i.test(x.rotulo));
  const temFinanciamento = itens.some((x) => ehFinanciamento(x) && x.valor > 0);

  // ---- dados insuficientes ----
  if (!temProposta) alertas.push({ nivel: 'info', tipo: 'dados', texto: 'Complete a simulação financeira para analisar a proposta.' });
  if (!politica) alertas.push({ nivel: 'info', tipo: 'dados', texto: 'Escolha o ranking do cliente.' });
  if (!renda) alertas.push({ nivel: 'info', tipo: 'dados', texto: 'Informe a renda do cliente para calcular os comprometimentos.' });
  const faltaParcelaBanco = temFinanciamento && parcelaBanco == null;
  if (faltaParcelaBanco) {
    alertas.push({ nivel: 'info', tipo: 'dados', texto: 'Informe a parcela do financiamento bancário para calcular o comprometimento total.' });
  }

  const pct = politica || {};
  const banco = parcelaBanco ?? 0;
  const entradasRenda = [['Renda bruta mensal', renda]];
  const entradasTotal = (parcela, rotuloParcela) => [
    [rotuloParcela, parcela], ['Parcela do financiamento bancário', parcelaBanco], ['Outras parcelas mensais', outras], ...entradasRenda,
  ];
  const ind = {
    proSoluto: indicador({
      chave: 'proSoluto',
      rotulo: 'Pró-soluto',
      formula: `${totalAnuais ? '(saldo parcelado + anuais)' : 'saldo parcelado com a construtora'}${fatorCarencia !== 1 ? ' × correção da carência' : ''} ÷ (${baseProSoluto === 'referencia' ? 'valor final − descontos' : BASES_PRO_SOLUTO[baseProSoluto]})`,
      entradas: [
        ['Saldo parcelado com a construtora', saldoParcelado],
        ...(totalAnuais ? [['Anuais (balões)', totalAnuais]] : []),
        ...(baseProSoluto === 'referencia' ? [['Correção da carência (fator)', fatorCarencia]] : []),
        ['Valor final do imóvel', valorImovel],
        ['Descontos', descontos],
        ...(baseProSoluto === 'menos_ato' ? [['Sinal no ato', sinalAto]] : []),
      ],
      numerador: proSoluto,
      denominador: valorImovel ? valorImovel - descontos - abateSinais : null,
      limite: politica ? pct.proSoluto : null,
      margemRotulo: 'pró-soluto',
    }),
    total: indicador({
      chave: 'total',
      rotulo: 'Comprometimento total',
      formula: '(parcela da construtora + financiamento + outras parcelas) ÷ renda',
      entradas: [...entradasSinalCom, ...entradasTotal(parcelaConstrutora, rotuloConstrutora)],
      numerador: parcelaConstrutora != null && !faltaParcelaBanco ? parcelaConstrutora + banco + outras : null,
      denominador: renda,
      limite: politica ? pct.comprometimentoTotal : null,
      margemRotulo: 'por mês',
    }),
    construtora: indicador({
      chave: 'construtora',
      rotulo: 'Comprometimento com a construtora',
      formula: sinalCom ? 'maior parcela mensal com a construtora ÷ renda' : 'parcela mensal da construtora ÷ renda',
      entradas: [...entradasSinalCom, [rotuloConstrutora, parcelaConstrutora], ...entradasRenda],
      numerador: parcelaConstrutora,
      denominador: renda,
      limite: politica ? pct.comprometimentoConstrutora : null,
      margemRotulo: 'por mês',
    }),
  };
  const indicadores = [ind.proSoluto, ind.total, ind.construtora];

  // ---- fluxo escalonado: cada faixa avaliada separadamente ----
  const cronograma = financeiro?.cronograma || [];
  const faixas = temProposta ? financeiro.escalonado.grupos.map((g) => {
    const periodo = `parcelas ${g.de}–${g.ate}`;
    const datas = [cronograma[g.de - 1]?.data, cronograma[g.ate - 1]?.data];
    const construtora = indicador({
      chave: 'construtora', rotulo: 'Construtora', formula: 'parcela da faixa ÷ renda',
      entradas: [['Parcela da faixa', g.valor], ...entradasRenda],
      numerador: g.valor, denominador: renda, limite: politica ? pct.comprometimentoConstrutora : null, margemRotulo: 'por mês',
    });
    const total = indicador({
      chave: 'total', rotulo: 'Total', formula: '(parcela da faixa + financiamento + outras parcelas) ÷ renda',
      entradas: entradasTotal(g.valor, 'Parcela da faixa'),
      numerador: faltaParcelaBanco ? null : g.valor + banco + outras, denominador: renda,
      limite: politica ? pct.comprometimentoTotal : null, margemRotulo: 'por mês',
    });
    return {
      de: g.de, ate: g.ate, periodo, meses: datas[0] ? `${mesAno(datas[0])} a ${mesAno(datas[1])}` : '',
      valor: g.valor, construtora, total, situacao: naoElegivel ? 'fora' : pior([construtora.situacao, total.situacao]),
    };
  }) : [];
  const faixaMaior = faixas.reduce((m, f) => (!m || f.valor > m.valor ? f : m), null);
  // escalonado: os meses do sinal com vêm antes da 1ª faixa e também são avaliados na renda
  const sinalComFaixa = sinalCom ? {
    construtora: indicador({
      chave: 'construtora', rotulo: 'Construtora', formula: 'parcela do sinal com ÷ renda', entradas: [['Parcela do sinal com', sinalCom.maiorParcela], ...entradasRenda],
      numerador: sinalCom.maiorParcela, denominador: renda, limite: politica ? pct.comprometimentoConstrutora : null, margemRotulo: 'por mês',
    }),
    total: indicador({
      chave: 'total', rotulo: 'Total', formula: '(parcela do sinal com + financiamento + outras parcelas) ÷ renda',
      entradas: entradasTotal(sinalCom.maiorParcela, 'Parcela do sinal com'),
      numerador: faltaParcelaBanco ? null : sinalCom.maiorParcela + banco + outras, denominador: renda,
      limite: politica ? pct.comprometimentoTotal : null, margemRotulo: 'por mês',
    }),
  } : null;

  // ---- alertas da política ----
  const comuns = []; // valem para os dois fluxos
  if (politica && temProposta) {
    if (naoElegivel && proSoluto > 0) {
      comuns.push({ nivel: 'alto', tipo: 'ranking', texto: 'Cliente não elegível: a política não permite parcelar pró-soluto, mas o plano tem saldo parcelado.' });
    }
    if (!naoElegivel && prazo > pct.prazoMax) {
      comuns.push({ nivel: 'alto', tipo: 'prazo', texto: `Prazo de ${prazo}x acima do máximo do ranking ${pct.rotulo} (${pct.prazoMax}x).` });
    }
    if (!naoElegivel && ind.proSoluto.situacao === 'fora') {
      comuns.push({ nivel: 'alto', tipo: 'proSoluto', texto: `Pró-soluto de ${fmtPct(ind.proSoluto.valor)} acima da política do ranking ${pct.rotulo} (${fmtPct(ind.proSoluto.limite)}).` });
    }
    if (!naoElegivel && (prazo > pct.prazoMax || ind.proSoluto.situacao === 'fora')) {
      comuns.push({ nivel: 'alto', tipo: 'ranking', texto: `Plano incompatível com o ranking ${pct.rotulo}: ajuste o prazo ou o pró-soluto.` });
    }
    alertas.push(...comuns);

    if (!naoElegivel) {
      for (const i of [ind.total, ind.construtora]) {
        if (i.situacao === 'fora') alertas.push({ nivel: 'alto', tipo: 'limite', texto: `Fluxo linear: ${i.rotulo.toLowerCase()} de ${fmtPct(i.valor)} acima do limite de ${fmtPct(i.limite)}.` });
      }
      for (const f of faixas) {
        for (const [i, nome] of [[f.total, 'comprometimento total'], [f.construtora, 'comprometimento com a construtora']]) {
          if (i.situacao === 'fora') {
            alertas.push({ nivel: 'alto', tipo: 'escalonado', texto: `Fluxo escalonado, ${f.periodo}${f.meses ? ` (${f.meses})` : ''}, parcela de ${fmtBRL(f.valor)}: ${nome} de ${fmtPct(i.valor)}, acima do limite de ${fmtPct(i.limite)}.` });
          }
        }
      }
      if (sinalComFaixa) {
        for (const [i, nome] of [[sinalComFaixa.total, 'comprometimento total'], [sinalComFaixa.construtora, 'comprometimento com a construtora']]) {
          if (i.situacao === 'fora') {
            alertas.push({ nivel: 'alto', tipo: 'escalonado', texto: `Fluxo escalonado, sinal com (${sinalCom.vezes}x de ${fmtBRL(sinalCom.maiorParcela)}): ${nome} de ${fmtPct(i.valor)}, acima do limite de ${fmtPct(i.limite)}.` });
          }
        }
      }
    }
  }

  // ---- resultado de cada fluxo e geral ----
  const completo = Boolean(temProposta && politica && renda && !faltaParcelaBanco);
  const sitComuns = comuns.some((a) => a.nivel === 'alto') ? 'fora' : 'dentro';
  const planos = completo ? {
    linear: naoElegivel ? 'fora' : pior([sitComuns, ind.total.situacao, ind.construtora.situacao]),
    escalonado: naoElegivel ? 'fora' : pior([sitComuns, ...faixas.map((f) => f.situacao), ...(sinalComFaixa ? [sinalComFaixa.construtora.situacao, sinalComFaixa.total.situacao] : [])]),
  } : { linear: 'sem_dados', escalonado: 'sem_dados' };
  // Geral: o melhor dos dois fluxos (o corretor escolhe um deles). Nunca "aprovado".
  const resumo = !completo ? 'incompleta'
    : GRAVIDADE[planos.linear] <= GRAVIDADE[planos.escalonado] ? planos.linear : planos.escalonado;

  return {
    ranking: cliente?.ranking || null,
    politica,
    baseProSoluto,
    indicadores,
    escalonado: { faixas, faixaMaior, situacao: planos.escalonado },
    planos,
    alertas,
    completo,
    resumo,
  };
}

/** Comparação de homologação: Audaz × sistema de referência (percentuais exibidos, 2 casas). */
/**
 * Escalonado oculto no plano: a análise passa a olhar só o fluxo linear (situação geral = a do linear,
 * sem os alertas das faixas do escalonado). Os indicadores não mudam.
 */
export function focoNoLinear(a) {
  return { ...a, resumo: a.completo ? a.planos.linear : a.resumo, alertas: a.alertas.filter((x) => x.tipo !== 'escalonado'), soLinear: true };
}

export function compararHomologacao(indicadores, referencia) {
  return indicadores.map((i) => {
    const ref = num(referencia?.[i.chave]);
    const audaz = i.valor != null ? Math.round(i.valor * 10000) / 100 : null;
    return {
      chave: i.chave,
      rotulo: i.rotulo,
      audaz,
      referencia: ref,
      diferenca: audaz != null && ref != null ? Math.round((audaz - ref) * 100) / 100 : null,
      confere: audaz != null && ref != null ? Math.abs(audaz - ref) < 0.005 : null,
    };
  });
}

const fmtPct = (f) => `${(f * 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
const fmtPP = (pp) => `${pp.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} p.p.`;
const fmtBRL = (v) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export { fmtPct, fmtPP, fmtBRL };
