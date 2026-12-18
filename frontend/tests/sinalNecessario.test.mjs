import assert from 'node:assert/strict';
import { test } from 'node:test';
import { simular } from '../src/utils/motorFinanceiro.js';
import { analisarRisco, politicasDoSite } from '../src/utils/analiseRisco.js';
import { sinalNecessario } from '../src/utils/sinalNecessario.js';

const config = politicasDoSite();
const motor = {
  valorImovel: 237600,
  abatimentos: [{ rotulo: 'Desconto', valor: 27000, desconto: true }, { rotulo: 'Financiamento', valor: 188790.16, tipo: 'financiamento' }],
  sinais: [{ rotulo: 'Sinal no ato', valor: 1000, data: '2026-12-21' }], quantidadeParcelas: 84,
  dataSimulacao: '2026-12-18', primeiroVencimento: '2027-01-15', mesesAteEntrega: 8,
  taxas: { pre: 0.005, pos: 0.015 }, faixasEscalonado: 4,
};
const fora = { ranking: 'ouro', renda: 2100, parcelaFinanciamento: 616.44, outrasParcelas: 300 };

test('dentro da política: não sugere nada', () => {
  assert.equal(sinalNecessario(motor, { ...fora, outrasParcelas: 0 }, config, { soLinear: true }), null);
});

test('fora: acha o menor sinal (em reais) que entra; um real a menos ainda fica fora', () => {
  const s = sinalNecessario(motor, fora, config, { soLinear: true });
  assert.ok(s.adicional > 0, JSON.stringify(s));
  assert.equal(s.atoNovo, 1000 + s.adicional);
  const com = (extra) => analisarRisco(simular({ ...motor, sinais: [{ ...motor.sinais[0], valor: 1000 + extra }] }), fora, config).planos.linear;
  assert.equal(com(s.adicional), 'dentro');
  assert.equal(com(s.adicional - 1), 'fora');
  assert.ok(s.indicadores.every((i) => i.situacao === 'dentro'));
});

test('não elegível e prazo acima do máximo: sinal não resolve, explica o motivo', () => {
  assert.match(sinalNecessario(motor, { ...fora, ranking: 'nao_elegivel' }, config).motivo, /quitar/);
  const cfg = { ...config, politicas: { ...config.politicas, ouro: { ...config.politicas.ouro, prazoMax: 60 } } };
  assert.match(sinalNecessario(motor, fora, cfg).motivo, /prazo/);
});
