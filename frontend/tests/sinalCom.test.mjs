// Sinal com: parcelas fixas nos primeiros meses do prazo, abate o saldo e conta no risco.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { simular } from '../src/utils/motorFinanceiro.js';
import { analisarRisco } from '../src/utils/analiseRisco.js';

const base = {
  valorImovel: 237600,
  abatimentos: [{ rotulo: 'Desconto', valor: 27000, desconto: true }, { rotulo: 'Financiamento bancário', valor: 150000, tipo: 'financiamento' }],
  sinais: [{ valor: 1000, data: '2026-12-18' }], quantidadeParcelas: 84, dataSimulacao: '2026-12-18',
  primeiroVencimento: '2027-01-15', mesesAteEntrega: 8, taxas: { pre: 0.005, pos: 0.015 }, faixasEscalonado: 4,
};
const ind = (a, chave) => a.indicadores.find((i) => i.chave === chave);
const cliente = { ranking: 'ouro', renda: 4000, parcelaFinanciamento: 700 };

test('sem sinal com, nada muda', () => {
  const r = simular(base);
  assert.equal(r.sinalCom, null);
  assert.equal(r.saldo, 59600);
  assert.equal(r.datas.primeiraParcela, '2027-01-15');
});

test('5.000 em 5x: abate o saldo, ocupa 5 meses e as 79 mensais começam depois', () => {
  const sem = simular(base);
  const r = simular({ ...base, quantidadeParcelas: 79, sinalCom: { valor: 5000, vezes: 5 } });
  assert.ok(r.ok, r.problemas.join('; '));
  assert.equal(r.saldo, sem.saldo - 5000);
  assert.deepEqual(r.sinalCom.parcelas.map((x) => [x.data, x.valor]), [
    ['2027-01-15', 1000], ['2027-02-15', 1000], ['2027-03-15', 1000], ['2027-04-15', 1000], ['2027-05-15', 1000],
  ]);
  assert.equal(r.datas.primeiraParcela, '2027-06-15');
  assert.equal(r.quantidadeParcelas, 79);
  assert.equal(r.cronograma.length, 79);
  // entrada fecha: sinais + sinal com + saldo
  assert.equal(Math.round((r.totalSinais + r.sinalCom.valor + r.saldo) * 100) / 100, r.composicao.entrada);
});

test('divisão com centavos: a última parcela leva a diferença', () => {
  const r = simular({ ...base, quantidadeParcelas: 81, sinalCom: { valor: 5000, vezes: 3 } });
  assert.deepEqual(r.sinalCom.parcelas.map((x) => x.valor), [1666.66, 1666.66, 1666.68]);
  assert.equal(r.sinalCom.maiorParcela, 1666.68);
});

test('validações do sinal com', () => {
  assert.ok(simular({ ...base, sinalCom: { valor: 5000, vezes: '' } }).problemas.includes('Sinal com: informe em quantas vezes.'));
  assert.ok(simular({ ...base, sinalCom: { valor: 70000, vezes: 5 } }).problemas.includes('Sinais, anuais e sinal com somados passam do valor da entrada.'));
});

test('risco: reduz o pró-soluto, a parcela do sinal com conta na renda e o prazo é o total', () => {
  const sem = analisarRisco(simular(base), cliente);
  const r = simular({ ...base, quantidadeParcelas: 79, sinalCom: { valor: 10000, vezes: 5 } });
  const a = analisarRisco(r, cliente);
  assert.ok(ind(a, 'proSoluto').valor < ind(sem, 'proSoluto').valor);
  // 2.000/mês do sinal com > parcela mensal: o pior mês é o do sinal com
  assert.ok(r.sinalCom.maiorParcela > r.linear.parcela);
  assert.equal(ind(a, 'construtora').valor, 2000 / 4000);
  assert.equal(ind(a, 'total').valor, (2000 + 700) / 4000);
  assert.ok(!a.alertas.some((x) => x.tipo === 'prazo')); // 5 + 79 = 84, dentro do máximo
  const longo = analisarRisco(simular({ ...base, quantidadeParcelas: 84, sinalCom: { valor: 5000, vezes: 5 } }), cliente);
  assert.ok(longo.alertas.some((x) => x.tipo === 'prazo' && /89x/.test(x.texto)));
});
