// Resumo do plano compartilhado: só formata o que motor, regras e análise de risco calcularam.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { simular } from '../src/utils/motorFinanceiro.js';
import { analisarRisco, focoNoLinear } from '../src/utils/analiseRisco.js';
import { comporDescontos, comporRecursos, configDoSimulador, abatimentosDoMotor } from '../src/utils/regrasProposta.js';
import { linkDoPlano, resumoDoPlano } from '../src/utils/compartilhar.js';

const config = configDoSimulador({});
const descontos = comporDescontos(config, { tabela: { ativo: true, modo: 'valor', valor: 27000 } }, 237600);
const recursos = comporRecursos(config, { financiamento: { valor: 188790.16 }, fgts: { valor: 0 } });
const lido = { valorOriginal: 237600, descontos, recursos, renda: 3500 };
const r = simular({
  valorImovel: 237600, abatimentos: abatimentosDoMotor(descontos, recursos),
  sinais: [{ rotulo: 'Sinal no ato', valor: 1000, data: '2026-12-21' }], quantidadeParcelas: 84,
  dataSimulacao: '2026-12-18', primeiroVencimento: '2027-01-15', mesesAteEntrega: 8,
  taxas: { pre: 0.005, pos: 0.015 }, faixasEscalonado: 4,
});
const s = { cliente: 'Maria Teste', empreendimento: 'Residencial X', unidade: 'BL03-0401', bloco: '03', tipologia: '2Q' };
const risco = analisarRisco(r, { ranking: 'ouro', renda: 3500, parcelaFinanciamento: 1000, outrasParcelas: 0 });

test('resumo traz todas as seções, os valores do motor e o link no fim', () => {
  const t = resumoDoPlano({ s, r, lido, risco, rotuloRanking: 'Ouro', link: 'https://x/#/plano/abc' });
  for (const sec of ['PLANO DE PAGAMENTO — AUDAZ', 'DADOS DO CLIENTE', 'EMPREENDIMENTO', 'COMPOSIÇÃO FINANCEIRA', 'PLANO DE PAGAMENTO*', 'ANÁLISE DE RISCO']) {
    assert.ok(t.includes(sec), sec);
  }
  assert.match(t, /Maria Teste/);
  assert.match(t, /Ranking: Ouro/);
  assert.match(t, /Valor final após descontos: R\$\s210\.600,00/);
  assert.match(t, /Saldo restante da entrada: R\$\s20\.809,84/);
  assert.match(t, /Sinal no ato: R\$\s1\.000,00 em 21\/12\/2026/);
  assert.match(t, /84x a partir de 15\/01\/2027/);
  assert.match(t, /9,93% \(limite 20,00%\)/);
  assert.doesNotMatch(t, /aprovad/i); // nunca declara aprovação
  assert.ok(t.trimEnd().endsWith('https://x/#/plano/abc'));
  assert.doesNotMatch(t, /FGTS/); // recurso zerado não aparece
});

test('linear oculto pelo admin não aparece; versão atualizada é identificada', () => {
  const t = resumoDoPlano({ s, r, lido, risco, mostrarLinear: false, atualizado: true, versao: 3 });
  assert.doesNotMatch(t, /parcela \(linear\)/);
  assert.match(t, /Fluxo escalonado: 1–21/);
  assert.match(t, /atualizado · versão 3/);
});

test('link do plano usa a rota do HashRouter', () => {
  assert.equal(linkDoPlano('tok_1', { origin: 'https://audazimob.online', pathname: '/squad/' }), 'https://audazimob.online/squad/#/plano/tok_1');
});

test('escalonado oculto (padrão): resumo só com o linear; mostrado quando o plano pede', () => {
  const oculto = resumoDoPlano({ s, r, lido, risco: focoNoLinear(risco) });
  assert.match(oculto, /Valor da parcela \(linear\)/);
  assert.doesNotMatch(oculto, /escalonado/i);
  const mostrado = resumoDoPlano({ s, r, lido, risco, mostrarEscalonado: true });
  assert.match(mostrado, /Fluxo escalonado: 1–21/);
});

test('foco no linear: situação geral é a do linear, sem alertas das faixas, indicadores iguais', () => {
  const a = { completo: true, resumo: 'dentro', planos: { linear: 'fora', escalonado: 'dentro' }, indicadores: [1],
    alertas: [{ tipo: 'escalonado', texto: 'x' }, { tipo: 'limite', texto: 'y' }] };
  const f = focoNoLinear(a);
  assert.equal(f.resumo, 'fora');
  assert.deepEqual(f.alertas.map((x) => x.tipo), ['limite']);
  assert.equal(f.indicadores, a.indicadores);
  assert.equal(focoNoLinear({ ...a, completo: false, resumo: 'incompleta' }).resumo, 'incompleta');
});
