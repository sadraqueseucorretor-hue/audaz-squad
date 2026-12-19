// Motor financeiro do Simulador Audaz — ÚNICO lugar com as fórmulas (a tela só exibe).
//
// Ideia central (valor presente em duas fases, como a planilha de referência):
//   • Os meses são contados a partir do MÊS DA SIMULAÇÃO, que já é o mês 1 (o vencimento em abril,
//     numa simulação feita em dezembro, está no mês 5).
//   • Mês m tem taxa pré-chaves enquanto m < meses até a entrega; depois, pós-chaves.
//   • O fator acumulado do mês m é D(m) = Π (1 + taxa do mês j), j = 1..m.
//   • As parcelas caem nas competências reais dos vencimentos (mês da data), não na quantidade de sinais.
//   • A parcela linear P é a que faz o valor presente do fluxo igualar o saldo da entrada:
//         saldo = Σ P / D(m_k)   →   P = saldo / Σ 1/D(m_k)
//   A fórmula da planilha  =(S/((1-(1+i)^-n1)/i + (1-(1+j)^-n2)/(j(1+i)^n1)))*(1+i)  é o caso em que a
//   1ª parcela está no mês 2 e as n1 primeiras parcelas são pré-chaves.
//   Convenção conferida com o simulador de referência: R$ 788,57 (histórico) e o cenário de 4 sinais
//   (entrega em 8 meses → linear R$ 583,14; escalonado R$ 620,62 / 635,29 / 578,99 / 395,76).
//
// Datas são strings "AAAA-MM-DD" (sem fuso horário, para não "pular" de dia).

// ---------- datas ----------
export function lerData(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  if (!m) return null;
  const [a, mes, d] = [+m[1], +m[2], +m[3]];
  if (mes < 1 || mes > 12 || d < 1 || d > diasNoMes(a, mes)) return null;
  return { a, mes, d };
}
export const diasNoMes = (a, mes) => new Date(Date.UTC(a, mes, 0)).getUTCDate();
const iso = ({ a, mes, d }) => `${a}-${String(mes).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const indiceMes = ({ a, mes }) => a * 12 + (mes - 1);
const comparar = (x, y) => indiceMes(x) - indiceMes(y) || x.d - y.d;

/** Soma meses mantendo o dia; em meses mais curtos usa o último dia (31/01 + 1 mês = 28/02). */
export function somarMeses(isoData, n) {
  const x = lerData(isoData);
  if (!x) return null;
  const idx = indiceMes(x) + n;
  const a = Math.floor(idx / 12);
  const mes = (idx % 12) + 1;
  return iso({ a, mes, d: Math.min(x.d, diasNoMes(a, mes)) });
}

/** Competência (mês) de uma data, contada a partir do mês da simulação (mês da simulação = 1). */
export const competencia = (isoData, isoSimulacao) => indiceMes(lerData(isoData)) - indiceMes(lerData(isoSimulacao)) + 1;

// ---------- dinheiro ----------
export const centavos = (v) => Math.round((Number(v) || 0) * 100) / 100;
const soma = (lista) => lista.reduce((s, v) => s + (Number(v) || 0), 0);

// ---------- 1. composição ----------
/**
 * Entrada = valor do imóvel − descontos − subsídio − FGTS − recursos próprios − financiamento − outros.
 * `abatimentos`: [{ rotulo, valor, desconto? }] (desconto: true para descontos comerciais/promocionais). Retorna a entrada e cada parcela da composição.
 */
export function comporEntrada({ valorImovel, abatimentos = [] }) {
  const itens = abatimentos.map((x) => ({ ...x, valor: centavos(x.valor) })).filter((x) => x.valor !== 0);
  const totalAbatimentos = centavos(soma(itens.map((x) => x.valor)));
  return { valorImovel: centavos(valorImovel), itens, totalAbatimentos, entrada: centavos(valorImovel - totalAbatimentos) };
}

// ---------- 2-4. sinais e cronograma ----------
/** Datas das parcelas: mensais a partir do 1º vencimento, no mesmo dia (ajustado ao fim do mês). */
export const datasDasParcelas = (primeiroVencimento, quantidade) =>
  Array.from({ length: quantidade }, (_, k) => somarMeses(primeiroVencimento, k));

// ---------- 5. correção ----------
/** Fase do mês m (m ≥ 1): pré-chaves enquanto m < meses até a entrega. */
export const ehPreChaves = (m, mesesAteEntrega) => m < mesesAteEntrega;
export const taxaDoMes = (m, mesesAteEntrega, taxas) => (ehPreChaves(m, mesesAteEntrega) ? taxas.pre : taxas.pos);

/** Fatores acumulados D(0..ate). */
export function fatoresAcumulados(ate, mesesAteEntrega, taxas) {
  const D = [1];
  for (let m = 1; m <= ate; m++) D.push(D[m - 1] * (1 + taxaDoMes(m, mesesAteEntrega, taxas)));
  return D;
}

/**
 * Calcula a simulação completa. Entrada:
 *   valorImovel, abatimentos[{rotulo, valor}], sinais[{rotulo, valor, data}],
 *   quantidadeParcelas, primeiroVencimento, dataSimulacao, mesesAteEntrega (ex.: 8),
 *   taxas { pre, pos } (ao mês, ex.: 0.005), faixasEscalonado (ex.: 4)
 *   sinalCom { valor, vezes } (opcional): valor em parcelas fixas (sem correção) a partir da data da 1ª
 *   parcela; abate o saldo e as mensais (quantidadeParcelas) começam depois dele.
 * Retorna valores, cronograma com a memória de cálculo de cada parcela e a lista de problemas.
 */
export function simular(p) {
  const problemas = [];
  const comp = comporEntrada(p);
  const sinais = (p.sinais || [])
    .map((s, i) => ({ rotulo: s.rotulo || (i === 0 ? 'Sinal no ato' : `Sinal ${i}`), valor: centavos(s.valor), data: s.data || '' }));
  const totalSinais = centavos(soma(sinais.map((s) => s.valor)));
  // Anuais (balões de dezembro): pagamentos à parte, abatidos pelo valor nominal do saldo a parcelar.
  const anuais = (p.anuais || [])
    .map((a, i) => ({ rotulo: a.rotulo || `Anual ${i + 1}`, valor: centavos(a.valor), data: a.data || '' }))
    .filter((a) => a.valor > 0);
  const totalAnuais = centavos(soma(anuais.map((a) => a.valor)));
  // Sinal com: pago em parcelas fixas nos primeiros meses do prazo; sai do saldo a parcelar.
  const scValor = centavos(p.sinalCom?.valor);
  const scVezes = Math.floor(Number(p.sinalCom?.vezes) || 0);
  const temSinalCom = scValor > 0;
  const saldo = centavos(comp.entrada - totalSinais - totalAnuais - (temSinalCom ? scValor : 0));
  const n = Math.max(0, Math.floor(Number(p.quantidadeParcelas) || 0));
  const taxas = { pre: Number(p.taxas?.pre) || 0, pos: Number(p.taxas?.pos) || 0 };

  // ---- validações ----
  if (comp.valorImovel <= 0) problemas.push('Informe o valor do imóvel.');
  if (comp.entrada < 0) problemas.push('Os abatimentos (descontos, subsídio, FGTS, financiamento…) passam do valor do imóvel.');
  if (!sinais.length || sinais[0].valor <= 0) problemas.push('O sinal no ato é obrigatório.');
  if (totalSinais > comp.entrada) problemas.push('A soma dos sinais passa do valor da entrada.');
  sinais.forEach((s) => { if (!lerData(s.data)) problemas.push(`${s.rotulo}: informe uma data válida.`); });
  const datasSinais = sinais.map((s) => lerData(s.data)).filter(Boolean);
  for (let i = 1; i < datasSinais.length; i++) {
    if (comparar(datasSinais[i], datasSinais[i - 1]) < 0) problemas.push('Os sinais precisam estar em ordem de data.');
  }
  const ref = lerData(p.dataSimulacao);
  const mesesEntregaTexto = String(p.mesesAteEntrega ?? '').trim();
  const mesesAteEntrega = Number(mesesEntregaTexto);
  const pv = lerData(p.primeiroVencimento);
  if (!ref) problemas.push('Informe a data da simulação.');
  if (!mesesEntregaTexto || !Number.isInteger(mesesAteEntrega) || mesesAteEntrega < 0) problemas.push('Informe em quantos meses é a entrega (0 se já entregue).');
  if (!pv) problemas.push('Informe a data da 1ª parcela.');
  if (n < 1) problemas.push('Informe a quantidade de parcelas.');
  const ultimoSinal = datasSinais.length ? datasSinais.reduce((a, b) => (comparar(a, b) >= 0 ? a : b)) : null;
  if (pv && ultimoSinal && comparar(pv, ultimoSinal) <= 0) problemas.push('A 1ª parcela precisa vencer depois do último sinal.');
  if (pv && ref && indiceMes(pv) < indiceMes(ref)) problemas.push('A 1ª parcela não pode vencer antes do mês da simulação.');
  if (ref && datasSinais.some((d) => indiceMes(d) < indiceMes(ref))) problemas.push('Os sinais não podem vencer antes do mês da simulação.');
  if (totalAnuais > 0 && centavos(totalSinais + totalAnuais) > comp.entrada) problemas.push('Sinais e anuais somados passam do valor da entrada.');
  if (temSinalCom) {
    if (scVezes < 1) problemas.push('Sinal com: informe em quantas vezes.');
    if (centavos(totalSinais + totalAnuais + scValor) > comp.entrada) problemas.push('Sinais, anuais e sinal com somados passam do valor da entrada.');
  }
  anuais.forEach((a) => {
    const d = lerData(a.data);
    if (!d) return problemas.push(`${a.rotulo}: informe uma data válida.`);
    if (d.mes !== 12) problemas.push(`${a.rotulo}: o anual vence somente em dezembro.`);
    if (ref && indiceMes(d) < indiceMes(ref)) problemas.push(`${a.rotulo}: não pode vencer antes do mês da simulação.`);
    // trava da entrega: mês da entrega = mês da simulação + meses até a entrega − 1
    if (ref && Number.isInteger(mesesAteEntrega) && indiceMes(d) > indiceMes(ref) + mesesAteEntrega - 1) {
      problemas.push(`${a.rotulo}: não pode vencer depois da entrega do empreendimento.`);
    }
  });

  // parcelas do sinal com: valor ÷ vezes em centavos; a última leva a diferença do arredondamento
  const sinalCom = temSinalCom && scVezes >= 1 && pv ? (() => {
    const cada = Math.floor((scValor / scVezes) * 100) / 100;
    const parcelas = datasDasParcelas(p.primeiroVencimento, scVezes)
      .map((data, k) => ({ numero: k + 1, data, valor: k === scVezes - 1 ? centavos(scValor - cada * (scVezes - 1)) : cada }));
    return { valor: scValor, vezes: scVezes, parcelas, maiorParcela: Math.max(...parcelas.map((x) => x.valor)) };
  })() : null;

  const base = { composicao: comp, sinais, totalSinais, anuais, totalAnuais, sinalCom, saldo, quantidadeParcelas: n, taxas, problemas };
  if (problemas.length || saldo <= 0) {
    if (!problemas.length && saldo <= 0) problemas.push(`Não há saldo para parcelar (os sinais${totalAnuais ? ' e anuais' : ''}${sinalCom ? ' e o sinal com' : ''} quitam a entrada).`);
    return { ...base, ok: false };
  }

  // ---- cronograma e memória de cálculo ----
  // com sinal com, a 1ª mensal vence no mês seguinte à última parcela dele
  const datas = datasDasParcelas(sinalCom ? somarMeses(p.primeiroVencimento, sinalCom.vezes) : p.primeiroVencimento, n);
  const meses = datas.map((d) => competencia(d, p.dataSimulacao));
  const D = fatoresAcumulados(meses[n - 1], mesesAteEntrega, taxas);
  const descontos = meses.map((m) => 1 / D[m]); // valor presente de R$ 1 pago no mês m

  // Linear: P = saldo / Σ 1/D(m)
  const somaDesc = soma(descontos);
  const exata = saldo / somaDesc;
  const parcela = centavos(exata);

  // Escalonado: faixas consecutivas equilibradas (as primeiras ficam com uma parcela a mais quando não divide:
  // 74 em 4 → 19, 19, 18, 18, como o simulador de referência); o saldo (em valor presente) é dividido entre elas
  // em pesos decrescentes F, F-1, …, 1 (4 faixas → 40%, 30%, 20%, 10%). Cada faixa tem parcela fixa.
  const faixas = Math.min(n, Math.max(1, Math.floor(Number(p.faixasEscalonado) || 1)));
  const limites = [];
  for (let f = 0, ini = 0; f < faixas; f++) {
    const tam = Math.floor(n / faixas) + (f < n % faixas ? 1 : 0);
    limites.push([ini, ini + tam]);
    ini += tam;
  }
  const somaPesos = soma(limites.map((_, f) => limites.length - f));
  const gruposEscalonado = limites.map(([a, b], f) => {
    const parte = (saldo * (limites.length - f)) / somaPesos; // valor presente que a faixa paga
    return { de: a + 1, ate: b, quantidade: b - a, parteValorPresente: centavos(parte), valor: centavos(parte / soma(descontos.slice(a, b))) };
  });
  const totalEscalonado = centavos(soma(gruposEscalonado.map((g) => g.valor * g.quantidade)));

  const cronograma = datas.map((data, k) => {
    const m = meses[k];
    return {
      numero: k + 1,
      data,
      competencia: m,
      fase: ehPreChaves(m, mesesAteEntrega) ? 'pré-chaves' : 'pós-chaves',
      taxa: taxaDoMes(m, mesesAteEntrega, taxas),
      fator: D[m],
      parcela,
      valorPresente: parcela * descontos[k],
    };
  });

  const totalParcelas = centavos(parcela * n);
  const vpArredondado = parcela * somaDesc;
  const parcelasPre = cronograma.filter((c) => c.fase === 'pré-chaves').length;

  return {
    ...base,
    ok: true,
    datas: {
      simulacao: p.dataSimulacao,
      mesesAteEntrega,
      // 1º mês com correção pós-chaves (mês da simulação + meses até a entrega − 1)
      inicioPosChaves: somarMeses(`${p.dataSimulacao.slice(0, 8)}01`, mesesAteEntrega - 1),
      primeiroSinal: sinais[0]?.data || null,
      ultimoSinal: ultimoSinal ? iso(ultimoSinal) : null,
      primeiraParcela: datas[0],
      ultimaParcela: datas[n - 1],
      mesDaPrimeiraParcela: meses[0],
      competenciasSinais: [...new Set(sinais.map((s) => (lerData(s.data) ? competencia(s.data, p.dataSimulacao) : null)))].filter((x) => x != null),
    },
    linear: {
      parcela,
      // correção acumulada do mês da simulação até o mês anterior à 1ª parcela (carência) — usada no pró-soluto
      fatorCarencia: D[meses[0] - 1],
      parcelaExata: exata,
      semCorrecao: centavos(saldo / n),
      total: totalParcelas,
      correcao: centavos(totalParcelas - saldo),
      parcelasPre,
      parcelasPos: n - parcelasPre,
      // diferença de valor presente causada só pelo arredondamento da parcela em centavos
      diferencaArredondamento: centavos(vpArredondado - saldo),
    },
    escalonado: { faixas: gruposEscalonado.length, grupos: gruposEscalonado, total: totalEscalonado, correcao: centavos(totalEscalonado - saldo) },
    resumo: {
      totalSinais,
      totalParcelasLinear: totalParcelas,
      // Total da operação: tudo o que é pago (financiamento, subsídio, FGTS, recursos próprios, sinais e
      // parcelas). Descontos (abatimentos marcados com desconto: true) não são pagamento.
      totalAnuais,
      totalSinalCom: sinalCom ? sinalCom.valor : 0,
      totalGeralLinear: centavos(totalSinais + totalAnuais + (sinalCom ? sinalCom.valor : 0) + totalParcelas + soma(comp.itens.filter((x) => !x.desconto).map((x) => x.valor))),
      pagoPeloClienteLinear: centavos(totalSinais + totalAnuais + (sinalCom ? sinalCom.valor : 0) + totalParcelas),
    },
    cronograma,
  };
}
