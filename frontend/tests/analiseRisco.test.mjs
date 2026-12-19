// Testes do módulo de análise de risco (independente do motor financeiro). Rodar: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { simular } from '../src/utils/motorFinanceiro.js';
import { analisarRisco, compararHomologacao, politicasDoSite, situacao } from '../src/utils/analiseRisco.js';

// Proposta já calculada (forma do resultado de simular()), para fixar exatamente os valores da referência.
const proposta = ({ valorImovel, saldo, parcela, prazo = 84, financiamento = 0, desconto = 0, sinais = [1000], grupos, fatorCarencia = 1 }) => ({
  ok: true,
  composicao: { valorImovel, itens: [
    ...(desconto ? [{ rotulo: 'Desconto comercial', valor: desconto, desconto: true }] : []),
    ...(financiamento ? [{ rotulo: 'Financiamento bancário', valor: financiamento }] : []),
  ] },
  sinais: sinais.map((valor) => ({ valor })),
  totalSinais: sinais.reduce((a, b) => a + b, 0),
  saldo,
  quantidadeParcelas: prazo,
  linear: { parcela, fatorCarencia },
  escalonado: { grupos: (grupos || [parcela]).map((valor, k, l) => ({ de: k * Math.ceil(prazo / l.length) + 1, ate: Math.min(prazo, (k + 1) * Math.ceil(prazo / l.length)), valor })) },
  cronograma: [],
});
const ind = (r, chave) => r.indicadores.find((i) => i.chave === chave);
const dois = (f) => (f * 100).toFixed(2);

// ---- Cenário de homologação (Corretor Desenrolado): Ouro, renda 2.100, banco 616,44 ----
// Valor final 237.600 e desconto 27.000 saem das telas do Audaz (8,76% sobre o valor e 9,88% sobre o valor − desconto).
const HOMOLOGACAO = {
  valorImovel: 237600, desconto: 27000, sinais: [1000], saldo: 20809.84, parcela: 419.17, financiamento: 150000,
  grupos: [447.14, 456.02, 415.61, 284.08],
  fatorCarencia: 1.005, // simulação dez/2026, 1ª parcela jan/2027 (antes da entrega): 1 mês a 0,5%
};
const CLIENTE = { ranking: 'ouro', renda: 2100, parcelaFinanciamento: 616.44, outrasParcelas: 0 };

test('homologação: pró-soluto 9,93% = 20.809,84 × 1,005 ÷ (237.600 − 27.000)', () => {
  const r = analisarRisco(proposta(HOMOLOGACAO), CLIENTE);
  const ps = ind(r, 'proSoluto');
  assert.equal(ps.numerador, 20809.84 * 1.005);
  assert.equal(ps.denominador, 210600);
  assert.equal(dois(ps.valor), '9.93');
  // as outras bases possíveis NÃO reproduzem a referência (documentado)
  assert.equal(dois(ind(analisarRisco(proposta(HOMOLOGACAO), CLIENTE, { ...politicasDoSite(), baseProSoluto: 'valor_descontos' }), 'proSoluto').valor), '9.88');
  assert.equal(dois(20809.84 / 237600), '8.76');
});

test('homologação: comprometimento total 49,31% e construtora 19,96%', () => {
  const r = analisarRisco(proposta(HOMOLOGACAO), CLIENTE);
  assert.equal(ind(r, 'total').numerador, 419.17 + 616.44);
  assert.equal(dois(ind(r, 'total').valor), '49.31');
  assert.equal(ind(r, 'total').situacao, 'dentro'); // passou → verde
  assert.equal(dois(ind(r, 'construtora').valor), '19.96');
  assert.equal(ind(r, 'construtora').situacao, 'dentro');
  const comp = compararHomologacao(r.indicadores, { proSoluto: 9.93, total: 49.31, construtora: 19.96 });
  assert.ok(comp.every((c) => c.confere), JSON.stringify(comp));
});

test('homologação: escalonado avaliado por faixa; a faixa 22–42 passa do total', () => {
  const r = analisarRisco(proposta(HOMOLOGACAO), CLIENTE);
  const f = r.escalonado.faixas;
  assert.deepEqual(f.map((x) => dois(x.total.valor)), ['50.65', '51.07', '49.15', '42.88']);
  assert.deepEqual(f.map((x) => x.total.situacao), ['fora', 'fora', 'dentro', 'dentro']);
  assert.equal(r.escalonado.faixaMaior.periodo, 'parcelas 22–42');
  assert.equal(r.planos.linear, 'dentro');
  assert.equal(r.planos.escalonado, 'fora');
  assert.equal(r.resumo, 'dentro'); // o linear se enquadra
  assert.ok(r.alertas.some((a) => a.tipo === 'escalonado' && a.texto.includes('parcelas 22–42') && a.texto.includes('51,07%')));
  assert.ok(!JSON.stringify(r).toLowerCase().includes('aprovad'));
});

test('motor real: pró-soluto do cenário calculado por simular() dá 9,93%', () => {
  const fin = simular({
    valorImovel: 237600,
    abatimentos: [{ rotulo: 'Desconto comercial', valor: 27000, desconto: true }, { rotulo: 'Financiamento bancário', valor: 188790.16 }],
    sinais: [{ rotulo: 'Sinal no ato', valor: 1000, data: '2026-12-21' }], quantidadeParcelas: 84,
    dataSimulacao: '2026-12-18', primeiroVencimento: '2027-01-15', mesesAteEntrega: 8,
    taxas: { pre: 0.005, pos: 0.015 }, faixasEscalonado: 4,
  });
  const antes = JSON.stringify(fin);
  const congelar = (o) => { Object.values(o).forEach((v) => v && typeof v === 'object' && congelar(v)); return Object.freeze(o); };
  const r = analisarRisco(congelar(fin), CLIENTE);
  assert.equal(fin.saldo, 20809.84);
  assert.equal(dois(ind(r, 'proSoluto').valor), '9.93');
  assert.equal(JSON.stringify(fin), antes); // a análise não altera a proposta
  assert.equal(r.escalonado.faixas.length, 4);
  assert.match(r.escalonado.faixas[0].meses, /jan\/2027/);
});

test('situação: só dentro (verde) ou fora (vermelho), sem faixa de atenção', () => {
  assert.equal(situacao(0.5, 0.5), 'dentro'); // no limite ainda passa
  assert.equal(situacao(0.4999, 0.5), 'dentro');
  assert.equal(situacao(0.5001, 0.5), 'fora');
  assert.equal(situacao(0.44, 0.5), 'dentro');
  assert.equal(situacao(null, 0.5), 'sem_dados');
  const cfg = politicasDoSite({ analiseRisco: { atencao: 0.95, baseProSoluto: 'menos_ato', politicas: { ouro: { comprometimentoTotal: 0.55 } } } });
  assert.equal(cfg.atencao, undefined); // config antiga com atenção é ignorada
  assert.equal(cfg.baseProSoluto, 'menos_ato');
  assert.equal(cfg.politicas.ouro.comprometimentoTotal, 0.55);
  assert.equal(cfg.politicas.ouro.proSoluto, 0.2);
  assert.equal(politicasDoSite({}).baseProSoluto, 'referencia');
  // config salva com a base antiga passa a usar a fórmula do simulador de referência
  assert.equal(politicasDoSite({ analiseRisco: { baseProSoluto: 'menos_sinais' } }).baseProSoluto, 'referencia');
});

test('alertas: fora do limite, prazo, pró-soluto e ranking incompatível', () => {
  const fin = proposta({ valorImovel: 200000, saldo: 30000, parcela: 500, prazo: 96, sinais: [0] });
  const r = analisarRisco(fin, { ranking: 'aco', renda: 2000, outrasParcelas: 400 });
  const tipos = r.alertas.map((a) => a.tipo);
  assert.ok(tipos.includes('prazo'));
  assert.ok(tipos.includes('proSoluto')); // 15% > 12%
  assert.ok(tipos.includes('ranking'));
  assert.ok(tipos.includes('limite'));
  assert.equal(ind(r, 'construtora').margemValor, -300);
  assert.equal(r.resumo, 'fora');
});

test('não elegível: não pode parcelar pró-soluto', () => {
  const r = analisarRisco(proposta({ valorImovel: 200000, saldo: 10000, parcela: 150 }), { ranking: 'nao_elegivel', renda: 3000 });
  assert.ok(r.alertas.some((a) => a.tipo === 'ranking' && /não elegível/i.test(a.texto)));
  assert.equal(r.resumo, 'fora');
});

test('dados insuficientes: sem ranking, renda ou parcela do banco não conclui', () => {
  const fin = proposta({ valorImovel: 200000, saldo: 10000, parcela: 150, financiamento: 150000 });
  const r = analisarRisco(fin, { ranking: '', renda: null });
  assert.equal(r.resumo, 'incompleta');
  assert.equal(r.alertas.filter((a) => a.tipo === 'dados').length, 3);
  assert.equal(ind(r, 'total').situacao, 'sem_dados');
  assert.equal(analisarRisco({ ok: false }, { ranking: 'ouro', renda: 2000 }).resumo, 'incompleta');
});

test('anuais (balões) não alteram o pró-soluto', async () => {
  const { simular } = await import('../src/utils/motorFinanceiro.js');
  const base = {
    valorImovel: 237600, abatimentos: [{ rotulo: 'Desconto', valor: 27000, desconto: true }, { rotulo: 'Financiamento bancário', valor: 150000, tipo: 'financiamento' }],
    sinais: [{ valor: 1000, data: '2026-12-18' }], quantidadeParcelas: 84, dataSimulacao: '2026-12-18',
    primeiroVencimento: '2027-01-15', mesesAteEntrega: 30, taxas: { pre: 0.005, pos: 0.015 }, faixasEscalonado: 4,
  };
  const cliente = { ranking: 'ouro', renda: 3000, parcelaFinanciamento: 700 };
  const sem = simular(base);
  const com = simular({ ...base, anuais: [{ valor: 3000, data: '2027-12-15' }, { valor: 3000, data: '2028-12-15' }] });
  assert.ok(sem.ok && com.ok);
  assert.ok(com.saldo < sem.saldo); // o balão abate o saldo parcelado…
  const pSem = ind(analisarRisco(sem, cliente), 'proSoluto');
  const pCom = ind(analisarRisco(com, cliente), 'proSoluto');
  assert.equal(pCom.valor, pSem.valor); // …mas o pró-soluto é o mesmo
  assert.ok(ind(analisarRisco(com, cliente), 'construtora').valor < ind(analisarRisco(sem, cliente), 'construtora').valor); // a parcela mensal cai
});

// ---- Cenário do simulador de referência (MCMV e SBPE): os mesmos dados dão os mesmos números ----
test('referência: linear 498,08, escalonado 539,91/537,32/498,19/325,65 e pró-soluto 8,11%', () => {
  const r = simular({
    valorImovel: 306800,
    abatimentos: [{ rotulo: 'Desconto', valor: 33500, desconto: true }, { rotulo: 'Financiamento bancário', valor: 238400, tipo: 'financiamento' }],
    sinais: [{ valor: 2000, data: '2026-12-19' }, { valor: 4000, data: '2027-01-19' }, { valor: 3500, data: '2027-02-19' }, { valor: 3100, data: '2027-03-19' }],
    quantidadeParcelas: 74, dataSimulacao: '2026-12-19', primeiroVencimento: '2027-04-21', mesesAteEntrega: 0, // entrega em branco
    taxas: { pre: 0.005, pos: 0.015 }, faixasEscalonado: 4, sinalCom: { valor: 4300, vezes: 10 },
  });
  assert.ok(r.ok, r.problemas.join('; '));
  assert.equal(r.saldo, 18000);
  assert.equal(r.linear.parcela, 498.08);
  // faixas equilibradas: 19, 19, 18, 18
  assert.deepEqual(r.escalonado.grupos.map((g) => [g.de, g.ate, g.valor]), [[1, 19, 539.91], [20, 38, 537.32], [39, 56, 498.19], [57, 74, 325.65]]);
  const ps = ind(analisarRisco(r, { ranking: 'ouro', renda: 3000, parcelaFinanciamento: 700 }), 'proSoluto');
  assert.equal(ps.denominador, 273300);
  assert.equal(dois(ps.valor), '8.11');
});
