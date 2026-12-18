// Testes da busca de unidade e do agrupamento do espelho. Rodar: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { termosDeBusca, unidadeCombina, numeroCurto, agruparEspelho } from '../src/utils/disponibilidade.js';

const u = (identificador, bloco, andar, tipo_planta = 'TIPO 2Q') => ({ identificador, bloco, andar, tipo_planta, tipo: 'Apartamento' });
const acha = (texto, unidade) => unidadeCombina(unidade, termosDeBusca(texto));

test('busca: unidade e bloco em vários formatos', () => {
  const x = u('BL03-0401', 'BL-03', 4);
  for (const t of ['bl03 401', 'BL03-0401', 'bloco 3', 'bloco 03 apto 401', 'BL-03', '0401', '401', 'bl3', 'tipo 2q', '']) {
    assert.ok(acha(t, x), t);
  }
  for (const t of ['bl04', 'bloco 4', '402', 'terreo']) assert.ok(!acha(t, x), t);
});

test('busca: bloco 1 não traz o bloco 10', () => {
  assert.ok(acha('bloco 1', u('BL01-0101', 'BL-01', 1)));
  assert.ok(!acha('bloco 1', u('BL10-0101', 'BL-10', 1)));
  assert.ok(!acha('bl1', u('BL11-0101', 'BL-11', 1)));
});

test('busca: planta com acento e barra', () => {
  assert.ok(acha('térreo c/ap', u('BL01-0101', 'BL-01', 1, 'TERREO 2Q C/AP')));
});

test('numeroCurto', () => {
  assert.equal(numeroCurto('BL03-0401'), '0401');
  assert.equal(numeroCurto('101'), '101');
});

test('espelho: blocos em ordem e andares do mais alto ao térreo', () => {
  const g = agruparEspelho([u('BL10-0101', 'BL-10', 1), u('BL02-0402', 'BL-02', 4), u('BL02-0101', 'BL-02', 1), u('BL02-0401', 'BL-02', 4)]);
  assert.deepEqual(g.map((b) => b.bloco), ['BL-02', 'BL-10']);
  assert.deepEqual(g[0].andares.map((a) => a.andar), [4, 1]);
  assert.deepEqual(g[0].andares[0].unidades.map((x) => x.identificador), ['BL02-0401', 'BL02-0402']);
});

test('admin: empreendimentos ocultos não aparecem; novos aparecem', async () => {
  const { empreendimentosVisiveis } = await import('../src/utils/disponibilidade.js');
  const lista = [{ id: 1, nome: 'A' }, { id: '2', nome: 'B' }, { id: 3, nome: 'C' }];
  assert.deepEqual(empreendimentosVisiveis(lista, { disponibilidade: { ocultos: ['1', 2] } }).map((e) => e.nome), ['C']);
  assert.equal(empreendimentosVisiveis(lista, {}).length, 3);
});

test('entrega: admin > Bora Vender > catálogo do Audaz', async () => {
  const { entregaDoEmpreendimento, textoEntrega } = await import('../src/utils/disponibilidade.js');
  const catalogo = [{ nome: 'Viva Vida Maracanaú', entrega: 'Dez/2027' }];
  const emp = { id: 7, nome: 'Direcional Viva Vida Maracanau' };
  assert.deepEqual(entregaDoEmpreendimento(emp, {}, catalogo), { texto: 'Dez/2027', origem: 'catalogo' });
  assert.deepEqual(entregaDoEmpreendimento({ ...emp, entrega: '2027-06-30' }, {}, catalogo), { texto: '2027-06-30', origem: 'bora' });
  assert.deepEqual(entregaDoEmpreendimento(emp, { disponibilidade: { entregas: { 7: ' Jun/2028 ' } } }, catalogo), { texto: 'Jun/2028', origem: 'admin' });
  assert.equal(entregaDoEmpreendimento({ id: 9, nome: 'Outro' }, {}, catalogo), null);
  assert.equal(textoEntrega('2027-06-30'), 'jun/2027');
  assert.equal(textoEntrega('Dez/2027'), 'dez/2027');
  assert.equal(textoEntrega('31/06/2027'), 'jun/2027');
  assert.equal(textoEntrega('2028'), '2028');
  assert.equal(textoEntrega('a definir'), 'a definir');
});

test('simulador: unidades escolhíveis e meses até a entrega', async () => {
  const { ehEscolhivel, mesesAteEntrega } = await import('../src/utils/disponibilidade.js');
  assert.ok(ehEscolhivel({ categoria_status: 'disponivel', status: 'Disponível' }));
  assert.ok(ehEscolhivel({ categoria_status: 'outro', status: 'Mirror' }));
  assert.ok(!ehEscolhivel({ categoria_status: 'vendida', status: 'Vendida' }));
  assert.ok(!ehEscolhivel({ categoria_status: 'outro', status: 'Fora de venda' }));
  // Conta o mês atual, como a Direcional: dez/2026 → jun/2027 = 7 (Viva Vida Maracanaú)
  assert.equal(mesesAteEntrega('jun/2027', '2026-12-18'), 7);
  assert.equal(mesesAteEntrega('2027-08-31', '2026-12-17'), 9);
  assert.equal(mesesAteEntrega('31/05/2029', '2026-12-17'), 30);
  assert.equal(mesesAteEntrega('2026-12-31', '2026-12-17'), 1);
  assert.equal(mesesAteEntrega('13/10/2017', '2026-12-17'), 0);
  assert.equal(mesesAteEntrega('2028', '2026-12-17'), null);
  assert.equal(mesesAteEntrega('', '2026-12-17'), null);
});
