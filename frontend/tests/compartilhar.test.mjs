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

test('resumo curto: cliente, imóvel, valores, entrada, parcela, risco e link no fim', () => {
  const t = resumoDoPlano({ s, r, lido, risco, rotuloRanking: 'Ouro', link: 'https://x/#/plano/abc' });
  assert.match(t, /^\*PLANO DE PAGAMENTO · AUDAZ\*/);
  assert.match(t, /\*Maria Teste\* · renda R\$\s3\.500,00 · Ouro/);
  assert.match(t, /Residencial X · BL03-0401 · 2Q/);
  assert.match(t, /Imóvel: R\$\s237\.600,00 → \*R\$\s210\.600,00\* com descontos/);
  assert.match(t, /Financiamento R\$\s188\.790,16/);
  assert.match(t, /Entrada: \*R\$\s21\.809,84\*/);
  assert.match(t, /Sinal no ato: R\$\s1\.000,00 \(21\/12\/2026\)/);
  assert.match(t, /\*84x de R\$\s415,44\* a partir de 15\/01\/2027/);
  assert.match(t, /Pró-soluto: 9,93% \(até 20%\)/);
  assert.doesNotMatch(t, /aprovad/i); // nunca declara aprovação
  assert.doesNotMatch(t, /FGTS/); // recurso zerado não aparece
  assert.ok(t.trimEnd().endsWith('https://x/#/plano/abc'));
  assert.ok(t.split('\n').length <= 20, `${t.split('\n').length} linhas`);
});

test('fora da política: já diz quanto de sinal falta; dentro: lembra que não é aprovação', () => {
  const fora = { ...risco, resumo: 'fora' };
  const t = resumoDoPlano({ s, r, lido, risco: fora, rotuloRanking: 'Prata', sugestaoSinal: { adicional: 3500, atoNovo: 4500, parcela: 300.12 } });
  assert.match(t, /❌ \*FORA DA POLÍTICA\* \(Prata\)/);
  assert.match(t, /Para entrar: \+ R\$\s3\.500,00 de sinal\* \(ato de R\$\s4\.500,00, parcela de R\$\s300,12\)/);
  const motivo = resumoDoPlano({ s, r, lido, risco: fora, sugestaoSinal: { motivo: 'Sinal não resolve.' } });
  assert.match(motivo, /👉 Sinal não resolve\./);
  const dentro = resumoDoPlano({ s, r, lido, risco: { ...risco, resumo: 'dentro' } });
  assert.match(dentro, /✅ \*DENTRO DA POLÍTICA\*/);
  assert.match(dentro, /Não é aprovação de crédito/);
});

test('linear oculto pelo admin não aparece; versão atualizada é identificada', () => {
  const t = resumoDoPlano({ s, r, lido, risco, mostrarLinear: false, atualizado: true, versao: 3 });
  assert.doesNotMatch(t, /84x de/);
  assert.match(t, /Escalonado: 1–21/);
  assert.match(t, /\(versão 3\)/);
});

test('link do plano usa a rota do HashRouter', () => {
  assert.equal(linkDoPlano('tok_1', { origin: 'https://audazimob.online', pathname: '/squad/' }), 'https://audazimob.online/squad/#/plano/tok_1');
});

test('escalonado oculto (padrão): resumo só com o linear; mostrado quando o plano pede', () => {
  const oculto = resumoDoPlano({ s, r, lido, risco: focoNoLinear(risco) });
  assert.match(oculto, /84x de/);
  assert.doesNotMatch(oculto, /escalonado/i);
  const mostrado = resumoDoPlano({ s, r, lido, risco, mostrarEscalonado: true });
  assert.match(mostrado, /Escalonado: 1–21/);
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
