// Proposta Comercial (PDF): os totais do documento fecham com o motor em vários cenários.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { simular } from '../src/utils/motorFinanceiro.js';
import { comporDescontos, comporRecursos, configDoSimulador, abatimentosDoMotor } from '../src/utils/regrasProposta.js';
import { dadosDaProposta, numeroDaProposta } from '../src/utils/propostaPDF.js';

const config = configDoSimulador({});

function cenario({ valor = 237600, desconto = 26900, recursos, sinais, anuais = [], parcelas = 84, primeiro = '2027-01-15', meses = 8, sinalCom }) {
  const descontos = comporDescontos(config, { tabela: { ativo: true, modo: 'valor', valor: desconto } }, valor);
  const rec = comporRecursos(config, recursos);
  const lido = { valorOriginal: valor, descontos, recursos: rec };
  const r = simular({
    valorImovel: valor, abatimentos: abatimentosDoMotor(descontos, rec), sinais, anuais, quantidadeParcelas: parcelas,
    dataSimulacao: '2026-12-18', primeiroVencimento: primeiro, mesesAteEntrega: meses,
    taxas: { pre: 0.005, pos: 0.015 }, faixasEscalonado: 4, ...(sinalCom ? { sinalCom } : {}),
  });
  assert.ok(r.ok, r.problemas.join('; '));
  return { r, d: dadosDaProposta({ r, lido }) };
}
const fecha = (d) => assert.deepEqual(d.conferencia, { valorFinal: true, entrada: true, plano: true });

test('poucos sinais, com subsídio: totais fecham e percentuais saem do valor final', () => {
  const { r, d } = cenario({
    recursos: { financiamento: { valor: 135466.16 }, subsidio_federal: { valor: 33424 }, moradia_ceara: { valor: 20000 } },
    sinais: [{ rotulo: 'Sinal no ato', valor: 1000, data: '2026-12-18' }],
  });
  fecha(d);
  assert.equal(d.valorFinal, 210700);
  assert.equal(d.recursos.length, 3);
  assert.equal(d.recursos.map((x) => x.rotulo).join(','), 'Financiamento bancário,Subsídio federal,Subsídio Moradia Ceará');
  assert.ok(Math.abs(d.recursos.reduce((t, x) => t + x.fracao, 0) + d.fracaoEntrada - 1) < 1e-9); // recursos + entrada = 100%
  assert.equal(d.totalSinais, 1000);
  assert.equal(d.parcela, r.linear.parcela); // parcela exatamente a do motor
  assert.equal(d.parcelas, 84);
});

test('vários sinais e anuais, subsídio zerado: recurso zerado some e o plano fecha', () => {
  const { d } = cenario({
    recursos: { financiamento: { valor: 170000 }, subsidio_federal: { valor: 0 }, fgts: { valor: 5000 } },
    sinais: [
      { rotulo: 'Sinal no ato', valor: 1500, data: '2026-12-18' }, { rotulo: 'Sinal 1', valor: 2000, data: '2027-01-18' },
      { rotulo: 'Sinal 2', valor: 2000, data: '2027-02-18' }, { rotulo: 'Sinal 3', valor: 2000, data: '2027-03-18' },
      { rotulo: 'Sinal 4', valor: 1000.55, data: '2027-04-18' },
    ],
    anuais: [{ valor: 1500, data: '2027-12-15' }],
    parcelas: 60, primeiro: '2027-05-15', meses: 18,
  });
  fecha(d);
  assert.equal(d.recursos.map((x) => x.rotulo).join(','), 'Financiamento bancário,FGTS');
  assert.equal(d.sinais.length, 5);
  assert.equal(d.totalSinais, 8500.55);
  assert.equal(d.anuais.length, 1);
  assert.equal(d.parcelas, 60);
});

test('prazos diferentes: a quantidade e a última parcela seguem o motor', () => {
  for (const parcelas of [12, 36, 100]) {
    const { r, d } = cenario({ recursos: { financiamento: { valor: 180000 } }, sinais: [{ valor: 3000, data: '2026-12-18' }], parcelas });
    fecha(d);
    assert.equal(d.parcelas, parcelas);
    assert.equal(d.ultimaParcela, r.datas.ultimaParcela);
  }
});

test('número da proposta: do plano compartilhado ou da data e hora', () => {
  assert.equal(numeroDaProposta({ token: 'YRWE2krs_v1Ad', versao: 4 }), 'AZ-YRWE2K-V4');
  assert.equal(numeroDaProposta({ agora: new Date(2026, 11, 19, 9, 5) }), 'AZ-261219-0905');
});

test('com sinal com: entra no plano e a entrada continua fechando', () => {
  const { d } = cenario({
    recursos: { financiamento: { valor: 160000 } }, sinais: [{ valor: 1000, data: '2026-12-18' }], parcelas: 79, sinalCom: { valor: 5000, vezes: 5 },
  });
  fecha(d);
  assert.equal(d.totalSinalCom, 5000);
  assert.equal(d.sinalCom.parcelas.length, 5);
  assert.equal(d.parcelas, 79);
  assert.equal(d.primeiraParcela, '2027-06-15');
});
