// Regras da proposta: descontos, composição da entrada, sinais, anuais, prazo e migração. Rodar: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { simular } from '../src/utils/motorFinanceiro.js';
import {
  abatimentosDoMotor, comporDescontos, comporRecursos, configDoSimulador, dezembrosDisponiveis,
  migrarSimulacao, podeAdicionarSinal, primeiraMensalAposSinais, sinaisDoMotor, validarAnuais,
} from '../src/utils/regrasProposta.js';

const cfg = configDoSimulador({});

test('descontos: valor final = original − descontos (R$ e %), desativado não conta, limites', () => {
  const d = comporDescontos(cfg, {
    tabela: { modo: 'percentual', percentual: 10 }, campanha: { valor: 2000 }, adimplencia: { valor: 500, ativo: false },
  }, 237600);
  assert.equal(d.total, 23760 + 2000);
  assert.equal(d.valorFinal, 237600 - 25760);
  const c2 = configDoSimulador({ simulador: { descontos: [{ id: 'x', nome: 'X', modo: 'valor', limiteValor: 1000 }] } });
  assert.ok(comporDescontos(c2, { x: { valor: 1500 } }, 100000).problemas.some((p) => /limite/.test(p)));
});

test('renomear não muda a conta; item excluído no admin continua contando (sem perda)', () => {
  const ren = configDoSimulador({ simulador: { descontos: cfg.descontos.map((x) => (x.id === 'campanha' ? { ...x, nome: 'Campanha de Natal' } : x)) } });
  assert.equal(comporDescontos(ren, { campanha: { valor: 2000 } }, 100000).total, 2000);
  const sem = configDoSimulador({ simulador: { descontos: [] } });
  const d = comporDescontos(sem, { campanha: { valor: 2000, rotulo: 'Bônus de campanha' } }, 100000);
  assert.equal(d.total, 2000);
  assert.ok(d.linhas[0].legado);
});

test('composição: entrada = valor final − financiamento − subsídios − FGTS (descontos e recursos separados)', () => {
  const d = comporDescontos(cfg, { tabela: { valor: 27000 } }, 237600);
  const r = comporRecursos(cfg, { financiamento: { valor: 150000 }, subsidio_federal: { valor: 20000 }, moradia_ceara: { valor: 10000 }, fgts: { valor: 5000 } });
  assert.equal(r.subsidios, 30000);
  const ab = abatimentosDoMotor(d, r);
  assert.deepEqual(ab.filter((x) => x.desconto).map((x) => x.valor), [27000]);
  assert.equal(ab.find((x) => x.id === 'financiamento').tipo, 'financiamento');
  const fin = simular({ valorImovel: 237600, abatimentos: ab, sinais: [{ valor: 1000, data: '2026-12-21' }], quantidadeParcelas: 84,
    dataSimulacao: '2026-12-18', primeiroVencimento: '2027-01-15', mesesAteEntrega: 8, taxas: { pre: 0.005, pos: 0.015 }, faixasEscalonado: 4 });
  assert.equal(fin.composicao.entrada, 237600 - 27000 - 185000);
  assert.equal(fin.saldo, fin.composicao.entrada - 1000);
});

test('sinais: ato sempre vai, vazios ficam fora, adicionar só se o admin permitir; prazo independe', () => {
  const s = sinaisDoMotor(cfg, [{ valor: 1000, data: '2026-12-21' }, { valor: 0, data: '2027-01-20' }, { valor: 500, data: '2027-02-19' }, { valor: 0 }]);
  assert.deepEqual(s.map((x) => x.rotulo), ['Sinal no ato', 'Sinal 2']);
  assert.ok(podeAdicionarSinal(cfg, 4));
  assert.ok(!podeAdicionarSinal(configDoSimulador({ simulador: { sinais: { permitirAdicionar: false } } }), 4));
});

test('anuais: dezembros até a entrega e limite de 50% da renda', () => {
  assert.deepEqual(dezembrosDisponiveis('2026-12-18', { entregaISO: '2027-06-30' }), []);
  assert.deepEqual(dezembrosDisponiveis('2026-12-18', { entregaISO: '2028-06-30' }), ['2027-12-15']);
  assert.deepEqual(dezembrosDisponiveis('2026-12-10', { mesesAteEntrega: 19 }), ['2026-12-15', '2027-12-15']);
  const ok = validarAnuais(cfg, [{ data: '2027-12-15', valor: 1050 }], { renda: 2100, disponiveis: ['2027-12-15'] });
  assert.equal(ok.limite, 1050);
  assert.equal(ok.problemas.length, 0);
  assert.equal(ok.linhas[0].restante, 0);
  const acima = validarAnuais(cfg, [{ data: '2027-12-15', valor: 1100 }], { renda: 2100, disponiveis: ['2027-12-15'] });
  assert.ok(acima.problemas.some((p) => /limite/.test(p)));
  assert.ok(validarAnuais(cfg, [{ data: '2028-12-15', valor: 100 }], { renda: 2100, disponiveis: ['2027-12-15'] }).problemas.length);
});

test('migração: simulação antiga não perde valores', () => {
  const m = migrarSimulacao({ descontoComercial: '27.000,00', subsidio: '20.000,00', fgts: '5.000,00', financiamento: '150.000,00',
    outros: [{ rotulo: 'Bônus', valor: '1.000,00' }], risco: { ranking: 'ouro', renda: '2.100,00', parcelaFinanciamento: '616,44' } });
  assert.equal(m.versao, 2);
  assert.equal(m.descontos.desconto_comercial.valor, '27.000,00');
  assert.equal(m.recursos.subsidio_federal.valor, '20.000,00');
  assert.equal(m.recursos.outro_antigo_1.rotulo, 'Bônus');
  assert.equal(m.ranking, 'ouro');
  assert.equal(m.renda, '2.100,00');
});

test('1ª mensal acompanha os sinais: mês seguinte ao último sinal com valor, mesmo dia', () => {
  const sinais = [{ valor: 1000, data: '2026-12-21' }, { valor: 0, data: '2027-01-20' }, { valor: 0, data: '2027-02-19' }, { valor: 0, data: '2027-03-21' }];
  assert.equal(primeiraMensalAposSinais(sinais, '2027-01-15'), '2027-01-15'); // só o ato
  sinais[1].valor = 500;
  assert.equal(primeiraMensalAposSinais(sinais, '2027-01-15'), '2027-02-15'); // sinal 1 em jan → mensal em fev
  sinais[3].valor = 500;
  assert.equal(primeiraMensalAposSinais(sinais, '2027-02-15'), '2027-04-15'); // sinal 3 em mar → abr
  sinais[3].valor = 0;
  assert.equal(primeiraMensalAposSinais(sinais, '2027-04-15'), '2027-02-15'); // tirou o sinal 3 → volta
  assert.equal(primeiraMensalAposSinais([{ valor: 1000, data: '2027-01-10' }], '2027-01-31'), '2027-02-28'); // fim do mês
  assert.equal(primeiraMensalAposSinais([{ valor: 1000, data: '2027-12-10' }], '2027-12-15'), '2028-01-15'); // virada do ano
});

test('correção das parcelas vem do admin (padrão 0,5% / 1,5% a.m.); valor inválido volta ao padrão', () => {
  assert.deepEqual(configDoSimulador({}).correcao, { pre: 0.5, pos: 1.5 });
  assert.deepEqual(configDoSimulador({ simulador: { correcao: { pre: 0.6, pos: 1.2 } } }).correcao, { pre: 0.6, pos: 1.2 });
  assert.deepEqual(configDoSimulador({ simulador: { correcao: { pre: 'x', pos: -1 } } }).correcao, { pre: 0.5, pos: 1.5 });
});
