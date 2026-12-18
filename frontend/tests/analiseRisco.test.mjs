// Testes do módulo de análise de risco (independente do motor financeiro). Rodar: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { simular } from '../src/utils/motorFinanceiro.js';
import { analisarRisco, politicasDoSite, situacao } from '../src/utils/analiseRisco.js';

// Proposta já calculada (forma do resultado de simular()), montada para o exemplo de referência.
const proposta = ({ valorImovel, saldo, parcela, prazo = 84, financiamento = 0, grupos }) => ({
  ok: true,
  composicao: { valorImovel, itens: financiamento ? [{ rotulo: 'Financiamento', valor: financiamento }] : [] },
  saldo,
  quantidadeParcelas: prazo,
  linear: { parcela },
  escalonado: { grupos: grupos || [{ valor: parcela }] },
});

const ind = (r, chave) => r.indicadores.find((i) => i.chave === chave);

test('exemplo de referência — cliente Ouro, renda R$ 2.100', () => {
  // pró-soluto 9,21% do imóvel; construtora 392,28 (18,68%); total 1.008,84 (48,04%)
  const fin = proposta({ valorImovel: 200000, saldo: 18420, parcela: 392.28, financiamento: 150000 });
  const r = analisarRisco(fin, { ranking: 'ouro', renda: 2100, parcelaFinanciamento: 616.56, outrasParcelas: 0 });
  const ps = ind(r, 'proSoluto');
  const total = ind(r, 'total');
  const constr = ind(r, 'construtora');
  assert.equal(ps.valor.toFixed(4), '0.0921');
  assert.equal(ps.limite, 0.2);
  assert.equal(ps.situacao, 'dentro');
  assert.equal(total.valor.toFixed(4), '0.4804');
  assert.equal(total.limite, 0.5);
  assert.equal(total.situacao, 'atencao');
  assert.equal(total.margemPP.toFixed(2), '1.96');
  assert.equal(total.margemValor, 41.16); // 50% de 2.100 − 1.008,84
  assert.equal(constr.valor.toFixed(4), '0.1868');
  assert.equal(constr.situacao, 'atencao');
  assert.equal(constr.margemValor, 27.72);
  assert.equal(r.resumo, 'atencao');
  assert.ok(r.alertas.some((a) => a.tipo === 'atencao' && /Comprometimento total/.test(a.texto)));
  assert.ok(!JSON.stringify(r).toLowerCase().includes('aprovad'));
});

test('situação: limites oficiais e faixa de atenção configurável', () => {
  assert.equal(situacao(0.5, 0.5), 'atencao'); // no limite ainda não está fora
  assert.equal(situacao(0.5001, 0.5), 'fora');
  assert.equal(situacao(0.44, 0.5), 'dentro');
  assert.equal(situacao(0.44, 0.5, 0.85), 'atencao');
  assert.equal(situacao(null, 0.5), 'sem_dados');
  const cfg = politicasDoSite({ analiseRisco: { atencao: 0.95, politicas: { ouro: { comprometimentoTotal: 0.55 } } } });
  assert.equal(cfg.atencao, 0.95);
  assert.equal(cfg.politicas.ouro.comprometimentoTotal, 0.55);
  assert.equal(cfg.politicas.ouro.proSoluto, 0.2); // o resto continua o padrão
  assert.equal(cfg.politicas.ouro.rotulo, 'Ouro');
});

test('alertas: fora do limite, prazo, pró-soluto e ranking incompatível', () => {
  const fin = proposta({ valorImovel: 200000, saldo: 30000, parcela: 500, prazo: 96 });
  const r = analisarRisco(fin, { ranking: 'aco', renda: 2000, outrasParcelas: 400 });
  const tipos = r.alertas.map((a) => a.tipo);
  assert.ok(tipos.includes('prazo'));
  assert.ok(tipos.includes('proSoluto')); // 15% > 12%
  assert.ok(tipos.includes('ranking'));
  assert.ok(tipos.includes('limite')); // construtora 25% > 10%; total 45% > 40%
  assert.equal(ind(r, 'construtora').margemValor, -300);
  assert.equal(r.resumo, 'fora');
});

test('não elegível: não pode parcelar pró-soluto', () => {
  const fin = proposta({ valorImovel: 200000, saldo: 10000, parcela: 150 });
  const r = analisarRisco(fin, { ranking: 'nao_elegivel', renda: 3000 });
  assert.ok(r.alertas.some((a) => a.tipo === 'ranking' && /não elegível/i.test(a.texto)));
  assert.equal(r.resumo, 'fora');
});

test('dados insuficientes: sem ranking, renda ou parcela do banco não conclui', () => {
  const fin = proposta({ valorImovel: 200000, saldo: 10000, parcela: 150, financiamento: 150000 });
  const r = analisarRisco(fin, { ranking: '', renda: null });
  assert.equal(r.resumo, 'incompleta');
  assert.equal(r.alertas.filter((a) => a.tipo === 'dados').length, 3);
  assert.equal(ind(r, 'total').situacao, 'sem_dados');
  const r2 = analisarRisco({ ok: false }, { ranking: 'ouro', renda: 2000 });
  assert.equal(r2.resumo, 'incompleta');
});

test('a análise só lê a proposta do motor financeiro (não altera nada)', () => {
  const fin = simular({
    valorImovel: 40000, abatimentos: [], sinais: [{ valor: 500, data: '2026-12-17' }], quantidadeParcelas: 84,
    dataSimulacao: '2026-12-17', primeiroVencimento: '2027-01-15', mesesAteEntrega: 8,
    taxas: { pre: 0.005, pos: 0.015 }, faixasEscalonado: 4,
  });
  const antes = JSON.stringify(fin);
  const congelar = (o) => { Object.values(o).forEach((v) => v && typeof v === 'object' && congelar(v)); return Object.freeze(o); };
  const r = analisarRisco(congelar(fin), { ranking: 'ouro', renda: 5000 });
  assert.equal(JSON.stringify(fin), antes);
  assert.equal(fin.linear.parcela, 788.57);
  assert.equal(ind(r, 'construtora').valor.toFixed(4), (788.57 / 5000).toFixed(4));
});
