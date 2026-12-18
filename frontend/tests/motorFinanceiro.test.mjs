// Testes do motor financeiro do Simulador Audaz (cenários de referência). Rodar: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { comporEntrada, simular, somarMeses, competencia } from '../src/utils/motorFinanceiro.js';

const taxas = { pre: 0.005, pos: 0.015 };
const base = (extra) => simular({
  valorImovel: 0, abatimentos: [], quantidadeParcelas: 84, taxas, faixasEscalonado: 4, ...extra,
});

test('composição: exemplo do pedido fecha em R$ 40.000', () => {
  const c = comporEntrada({ valorImovel: 274700, abatimentos: [
    { rotulo: 'Desconto', valor: 5000, desconto: true }, { rotulo: 'Subsídio', valor: 20000 },
    { rotulo: 'FGTS', valor: 10000 }, { rotulo: 'Financiamento', valor: 199700 },
  ] });
  assert.equal(c.entrada, 40000);
});

test('datas: meses com dias diferentes e competência', () => {
  assert.equal(somarMeses('2027-01-31', 1), '2027-02-28');
  assert.equal(somarMeses('2028-01-31', 1), '2028-02-29');
  assert.equal(somarMeses('2026-12-22', 3), '2027-03-22');
  assert.equal(competencia('2027-04-15', '2026-12-17'), 5); // mês da simulação = mês 1
  // dois sinais no mesmo mês = mesma competência
  assert.equal(competencia('2027-01-02', '2026-12-22'), competencia('2027-01-30', '2026-12-22'));
});

test('planilha: fórmula =(200000/(…15…69…))*(1+0,5%) = R$ 3.713,04', () => {
  // 1ª parcela no mês 2; 15 parcelas pré-chaves (meses 2–16) → entrega em 17 meses.
  const r = base({ valorImovel: 200500, sinais: [{ valor: 500, data: '2026-12-17' }],
    dataSimulacao: '2026-12-17', primeiroVencimento: '2027-01-15', mesesAteEntrega: 17 });
  assert.equal(r.saldo, 200000);
  assert.equal(r.linear.parcelasPre, 15);
  assert.equal(r.linear.parcela, 3713.04);
});

test('planilha (cenário histórico): saldo R$ 39.500, 84x, 1ª em 15/01/2027 → R$ 788,57', () => {
  // Simulação em dezembro/2026, entrega em 8 meses: parcelas de jan a jun/2027 são pré-chaves.
  const r = base({ valorImovel: 40000, sinais: [{ valor: 500, data: '2026-12-17' }],
    dataSimulacao: '2026-12-17', primeiroVencimento: '2027-01-15', mesesAteEntrega: 8 });
  assert.equal(r.saldo, 39500);
  assert.equal(r.linear.parcelasPre, 6);
  assert.equal(r.linear.parcela, 788.57);
  assert.equal(r.quantidadeParcelas, 84);
});

test('cenário 1 (conferido no simulador de referência): 4 sinais, 84x, entrega em 8 meses', () => {
  const r = base({ valorImovel: 30000, sinais: [
    { valor: 500, data: '2026-12-22' }, { valor: 500, data: '2027-01-21' },
    { valor: 500, data: '2027-02-20' }, { valor: 500, data: '2027-03-22' },
  ], dataSimulacao: '2026-12-17', primeiroVencimento: '2027-04-15', mesesAteEntrega: 8 });
  assert.ok(r.ok, r.problemas.join('; '));
  assert.equal(r.saldo, 28000);
  assert.equal(r.cronograma.length, 84); // os sinais não reduzem o prazo
  assert.equal(r.datas.mesDaPrimeiraParcela, 5);
  assert.equal(r.linear.parcelasPre, 3); // abr–jun/2027
  assert.equal(r.linear.parcela, 583.14);
  assert.equal(r.linear.semCorrecao, 333.33);
  assert.deepEqual(r.escalonado.grupos.map((g) => [g.de, g.ate]), [[1, 21], [22, 42], [43, 63], [64, 84]]);
  assert.deepEqual(r.escalonado.grupos.map((g) => g.valor), [620.62, 635.29, 578.99, 395.76]);
});

test('escalonado: pesos 4-3-2-1 do saldo em valor presente; 1 faixa = linear', () => {
  const p = { valorImovel: 40000, sinais: [{ valor: 500, data: '2026-12-17' }],
    dataSimulacao: '2026-12-17', primeiroVencimento: '2027-01-15', mesesAteEntrega: 8 };
  const r = base(p);
  assert.deepEqual(r.escalonado.grupos.map((g) => g.parteValorPresente), [15800, 11850, 7900, 3950]);
  assert.equal(base({ ...p, faixasEscalonado: 1 }).escalonado.grupos[0].valor, r.linear.parcela);
});

test('validações', () => {
  const r = base({ valorImovel: 10000, sinais: [{ valor: 20000, data: '2026-12-22' }],
    dataSimulacao: '2026-12-22', primeiroVencimento: '2026-11-10', mesesAteEntrega: '' });
  assert.equal(r.ok, false);
  const txt = r.problemas.join(' | ');
  assert.match(txt, /sinais passa do valor da entrada/);
  assert.match(txt, /depois do último sinal/);
  assert.match(txt, /antes do mês da simulação/);
  assert.match(txt, /quantos meses é a entrega/);
});

test('anuais: abatem do saldo, só em dezembro e até a entrega; sem anuais nada muda', () => {
  const cenario = (anuais, meses = 19) => base({ valorImovel: 40000, sinais: [{ valor: 500, data: '2026-12-17' }],
    dataSimulacao: '2026-12-17', primeiroVencimento: '2027-01-15', mesesAteEntrega: meses, anuais });
  const sem = cenario([]);
  const com = cenario([{ valor: 1050, data: '2027-12-15' }]);
  assert.equal(sem.saldo, 39500);
  assert.equal(com.saldo, 38450); // 39.500 − 1.050
  assert.equal(com.totalAnuais, 1050);
  assert.ok(com.ok);
  assert.ok(com.linear.parcela < sem.linear.parcela);
  assert.equal(com.quantidadeParcelas, 84); // o prazo não muda
  assert.equal(com.resumo.pagoPeloClienteLinear, Math.round((500 + 1050 + com.linear.total) * 100) / 100);
  // só dezembro
  assert.ok(cenario([{ valor: 100, data: '2027-11-15' }]).problemas.some((p) => /dezembro/.test(p)));
  // entrega em jun/2027 (7 meses a partir de dez/2026): dez/2027 é depois da entrega
  assert.ok(cenario([{ valor: 100, data: '2027-12-15' }], 7).problemas.some((p) => /depois da entrega/.test(p)));
  // entrega em jun/2028 (19 meses): dez/2027 pode, dez/2028 não
  assert.ok(cenario([{ valor: 100, data: '2027-12-15' }], 19).ok);
  assert.ok(cenario([{ valor: 100, data: '2028-12-15' }], 19).problemas.some((p) => /depois da entrega/.test(p)));
  // sinais + anuais não passam da entrada
  assert.ok(cenario([{ valor: 39600, data: '2027-12-15' }]).problemas.some((p) => /passam do valor da entrada/.test(p)));
});
