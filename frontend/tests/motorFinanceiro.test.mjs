// Testes do motor financeiro do Simulador Audaz (cenários de referência). Rodar: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { comporEntrada, simular, somarMeses, competencia } from '../src/utils/motorFinanceiro.js';

const taxas = { pre: 0.005, pos: 0.015 };
const base = (extra) => simular({
  valorImovel: 0, abatimentos: [], quantidadeParcelas: 84, taxas, faixasEscalonado: 4, aumentoEscalonado: 0, ...extra,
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
  assert.equal(competencia('2027-01-15', '2026-11-16'), 2);
  // dois sinais no mesmo mês = mesma competência
  assert.equal(competencia('2027-01-02', '2026-12-22'), competencia('2027-01-30', '2026-12-22'));
});

test('planilha: fórmula =(200000/(…15…69…))*(1+0,5%) = R$ 3.713,04', () => {
  // 1ª parcela 2 meses após a referência; 15 parcelas pré-chaves → entrega no 16º mês.
  const r = base({ valorImovel: 200500, sinais: [{ valor: 500, data: '2026-11-16' }],
    dataReferencia: '2026-11-16', primeiroVencimento: '2027-01-15', dataEntrega: somarMeses('2026-11-16', 16) });
  assert.equal(r.saldo, 200000);
  assert.equal(r.linear.parcelasPre, 15);
  assert.equal(r.linear.parcela, 3713.04);
});

test('planilha (cenário histórico): saldo R$ 39.500, 84x, 1ª em 15/01/2027 → R$ 788,57', () => {
  // Reproduz com 6 parcelas pré-chaves (entrega em junho/2027, referência em novembro/2026).
  const r = base({ valorImovel: 40000, sinais: [{ valor: 500, data: '2026-11-16' }],
    dataReferencia: '2026-11-16', primeiroVencimento: '2027-01-15', dataEntrega: '2027-06-30' });
  assert.equal(r.saldo, 39500);
  assert.equal(r.linear.parcelasPre, 6);
  assert.equal(r.linear.parcela, 788.57);
  assert.equal(r.quantidadeParcelas, 84);
});

test('cenário 1: 4 sinais não reduzem o prazo; saldo R$ 28.000 em 84x', () => {
  const r = base({ valorImovel: 30000, sinais: [
    { valor: 500, data: '2026-12-22' }, { valor: 500, data: '2027-01-21' },
    { valor: 500, data: '2027-02-20' }, { valor: 500, data: '2027-03-22' },
  ], dataReferencia: '2026-12-22', primeiroVencimento: '2027-04-15', dataEntrega: somarMeses('2026-12-22', 8) });
  assert.ok(r.ok, r.problemas.join('; '));
  assert.equal(r.saldo, 28000);
  assert.equal(r.cronograma.length, 84);
  assert.equal(r.datas.mesesAtePrimeiraParcela, 4);
  assert.equal(r.linear.parcelasPre, 5); // abr–ago/2027
  assert.ok(r.linear.parcela > 28000 / 84);
});

test('escalonado com aumento 0 = linear; com aumento, mesmo valor presente', () => {
  const p = { valorImovel: 40000, sinais: [{ valor: 500, data: '2026-11-16' }],
    dataReferencia: '2026-11-16', primeiroVencimento: '2027-01-15', dataEntrega: '2027-06-30' };
  const r0 = base(p);
  assert.ok(r0.escalonado.grupos.every((g) => g.valor === r0.linear.parcela));
  const r5 = base({ ...p, aumentoEscalonado: 0.05 });
  assert.deepEqual(r5.escalonado.grupos.map((g) => [g.de, g.ate]), [[1, 21], [22, 42], [43, 63], [64, 84]]);
  assert.ok(r5.escalonado.grupos[0].valor < r0.linear.parcela && r5.escalonado.grupos[3].valor > r0.linear.parcela);
});

test('validações', () => {
  const r = base({ valorImovel: 10000, sinais: [{ valor: 20000, data: '2026-12-22' }],
    dataReferencia: '2026-12-22', primeiroVencimento: '2026-12-10', dataEntrega: '2026-01-01' });
  assert.equal(r.ok, false);
  const txt = r.problemas.join(' | ');
  assert.match(txt, /sinais passa do valor da entrada/);
  assert.match(txt, /depois do último sinal/);
  assert.match(txt, /entrega não pode ser antes/);
});
