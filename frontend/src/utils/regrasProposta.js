// Regras operacionais da proposta do Simulador Audaz: configuração do admin (descontos, recursos,
// sinais, anuais, campos), montagem da entrada do motor e validações de preenchimento.
// As CONTAS continuam todas no motor financeiro (motorFinanceiro.js): aqui só se organiza o que
// entra nele. O papel de cada linha na fórmula vem da SEÇÃO (desconto × recurso) e do `tipo` do
// recurso, nunca do nome — renomear um item no admin não muda nenhuma conta.

import { centavos, diasNoMes } from './motorFinanceiro.js';

export const SECOES = {
  cliente: 'Dados do cliente',
  imovel: 'Empreendimento e unidade',
  descontos: 'Descontos comerciais',
  composicao: 'Composição financeira',
  sinais: 'Ato e sinais',
  parcelamento: 'Parcelamento',
};

export const CAMPOS_OBRIGATORIOS = {
  cliente: 'Nome do cliente',
  renda: 'Renda bruta mensal',
  ranking: 'Ranking do cliente',
  parcelaFinanciamento: 'Parcela do financiamento',
  observacoes: 'Observações',
  empreendimento: 'Empreendimento',
  unidade: 'Unidade',
};

/** O que cada recurso representa (define o papel na conta e na análise de risco). */
export const TIPOS_RECURSO = { financiamento: 'Financiamento', subsidio: 'Subsídio', fgts: 'FGTS', outro: 'Outro recurso' };
export const MODOS_DESCONTO = { valor: 'Valor em R$', percentual: 'Percentual', ambos: 'R$ ou %' };

const desconto = (id, nome, modo = 'valor') => ({ id, nome, modo, ativo: true, obrigatorio: false, limiteValor: null, limitePercentual: null });
const recurso = (id, nome, tipo) => ({ id, nome, tipo, ativo: true, obrigatorio: false });

export const CONFIG_PADRAO = {
  descontos: [
    desconto('bons_antecedentes', 'Bons antecedentes'),
    desconto('tabela', 'Desconto de tabela', 'ambos'),
    desconto('adimplencia', 'Bônus de adimplência'),
    desconto('campanha', 'Bônus de campanha'),
    desconto('volta_caixa', 'Volta à Caixa'),
    desconto('folga_tabela', 'Folga de tabela'),
    desconto('coordenador', 'Desconto do coordenador', 'ambos'),
    desconto('outros', 'Outros descontos'),
  ],
  recursos: [
    recurso('financiamento', 'Financiamento bancário', 'financiamento'),
    recurso('subsidio_federal', 'Subsídio federal', 'subsidio'),
    recurso('subsidio_estadual', 'Subsídio estadual', 'subsidio'),
    recurso('moradia_ceara', 'Subsídio Moradia Ceará', 'subsidio'),
    recurso('fgts', 'FGTS', 'fgts'),
    recurso('recursos_proprios', 'Recursos próprios adicionais', 'outro'),
  ],
  sinais: { rotulos: ['Sinal no ato', 'Sinal 1', 'Sinal 2', 'Sinal 3'], permitirAdicionar: true, maximo: 8 },
  anuais: { habilitado: true, limiteRenda: 0.5, dia: 15 },
  // correção das mensais em % ao mês (só o admin vê e altera; vale para simulações novas)
  correcao: { pre: 0.5, pos: 1.5 },
  mostrarLinear: true,
  prazos: [12, 24, 36, 48, 60, 72, 84, 96, 120, 150],
  prazoPadrao: 84,
  permitirPrazoPersonalizado: true,
  faixas: [1, 2, 3, 4, 5, 6],
  faixasPadrao: 4,
  camposObrigatorios: {},
  camposAdicionais: [],
  ordemSecoes: Object.keys(SECOES),
};

const lista = (v, padrao) => (Array.isArray(v) ? v : padrao);

/** Configuração efetiva do simulador: o padrão com o que o admin salvou (config do site `simulador`). */
const taxa = (v, padrao) => (Number.isFinite(Number(v)) && Number(v) >= 0 && Number(v) < 20 && v !== '' && v != null ? Number(v) : padrao);
const taxas = (c = {}) => ({ pre: taxa(c?.pre, CONFIG_PADRAO.correcao.pre), pos: taxa(c?.pos, CONFIG_PADRAO.correcao.pos) });

export function configDoSimulador(site) {
  const c = site?.simulador || {};
  const ordem = lista(c.ordemSecoes, []).filter((k) => SECOES[k]);
  return {
    ...CONFIG_PADRAO,
    ...c,
    descontos: lista(c.descontos, CONFIG_PADRAO.descontos),
    recursos: lista(c.recursos, CONFIG_PADRAO.recursos),
    sinais: { ...CONFIG_PADRAO.sinais, ...(c.sinais || {}) },
    anuais: { ...CONFIG_PADRAO.anuais, ...(c.anuais || {}) },
    correcao: taxas(c.correcao),
    prazos: lista(c.prazos, CONFIG_PADRAO.prazos).filter((n) => Number.isInteger(n) && n > 0),
    faixas: lista(c.faixas, CONFIG_PADRAO.faixas).filter((n) => Number.isInteger(n) && n > 0),
    camposObrigatorios: { ...(c.camposObrigatorios || {}) },
    camposAdicionais: lista(c.camposAdicionais, []),
    // seções que faltarem na ordem salva vão para o fim, na ordem padrão
    ordemSecoes: [...ordem, ...Object.keys(SECOES).filter((k) => !ordem.includes(k))],
    mostrarLinear: c.mostrarLinear !== false,
  };
}

// ---------- descontos comerciais ----------

/**
 * Descontos da proposta: VALOR FINAL = VALOR ORIGINAL − TOTAL DOS DESCONTOS.
 * @param estado  { [id]: { ativo, modo, valor, percentual, descricao, rotulo? } } (números já lidos)
 * Itens que o admin desativou/excluiu continuam contando se a simulação já tinha valor (não some nada em silêncio).
 */
export function comporDescontos(config, estado = {}, valorOriginal = 0) {
  const tipos = config.descontos.filter((t) => t.ativo !== false);
  const ids = new Set(tipos.map((t) => t.id));
  const legados = Object.entries(estado)
    .filter(([id, e]) => !ids.has(id) && e?.ativo !== false && (Number(e?.valor) > 0 || Number(e?.percentual) > 0))
    .map(([id, e]) => ({
      ...(config.descontos.find((t) => t.id === id) || desconto(id, e.rotulo || id, e.modo || 'valor')),
      legado: true,
    }));
  const problemas = [];
  const linhas = [...tipos, ...legados].map((t) => {
    const e = estado[t.id] || {};
    const ativo = e.ativo !== false;
    const modo = t.modo === 'ambos' ? (e.modo === 'percentual' ? 'percentual' : 'valor') : t.modo;
    const percentual = Number(e.percentual) || 0;
    const valor = !ativo ? 0 : modo === 'percentual' ? centavos((valorOriginal * percentual) / 100) : centavos(Number(e.valor) || 0);
    if (ativo) {
      if (valor < 0 || percentual < 0) problemas.push(`${t.nome}: o desconto não pode ser negativo.`);
      if (t.limiteValor != null && valor > t.limiteValor) problemas.push(`${t.nome}: acima do limite de ${brl(t.limiteValor)}.`);
      const pctEfetivo = valorOriginal > 0 ? (valor / valorOriginal) * 100 : 0;
      if (t.limitePercentual != null && pctEfetivo > t.limitePercentual + 1e-9) problemas.push(`${t.nome}: acima do limite de ${num2(t.limitePercentual)}% do valor original.`);
    }
    return { id: t.id, rotulo: t.nome, modo, ativo, valor, percentual, descricao: e.descricao || '', legado: Boolean(t.legado), tipo: t };
  });
  const total = centavos(linhas.reduce((s, l) => s + l.valor, 0));
  if (total > valorOriginal && valorOriginal > 0) problemas.push('Os descontos passam do valor original da unidade.');
  return { linhas, total, valorFinal: centavos(valorOriginal - total), problemas };
}

// ---------- composição financeira (recursos de pagamento) ----------

/** Recursos que reduzem a entrada (financiamento, subsídios, FGTS, outros). Não são desconto. */
export function comporRecursos(config, estado = {}) {
  const ativos = config.recursos.filter((t) => t.ativo !== false);
  const ids = new Set(ativos.map((t) => t.id));
  const legados = Object.entries(estado)
    .filter(([id, e]) => !ids.has(id) && Number(e?.valor) > 0)
    .map(([id, e]) => ({ ...(config.recursos.find((t) => t.id === id) || recurso(id, e.rotulo || id, e.tipo || 'outro')), legado: true }));
  const linhas = [...ativos, ...legados].map((t) => ({
    id: t.id, rotulo: t.nome, tipo: t.tipo || 'outro', valor: centavos(Number(estado[t.id]?.valor) || 0), legado: Boolean(t.legado), config: t,
  }));
  const porTipo = (tipo) => centavos(linhas.filter((l) => l.tipo === tipo).reduce((s, l) => s + l.valor, 0));
  return {
    linhas,
    total: centavos(linhas.reduce((s, l) => s + l.valor, 0)),
    financiamento: porTipo('financiamento'),
    subsidios: porTipo('subsidio'),
    fgts: porTipo('fgts'),
    outros: porTipo('outro'),
  };
}

/** Abatimentos do motor: descontos (desconto: true) e depois os recursos (com o tipo). */
export function abatimentosDoMotor(descontos, recursos) {
  return [
    ...descontos.linhas.filter((l) => l.valor !== 0).map((l) => ({ id: l.id, rotulo: l.rotulo, valor: l.valor, desconto: true })),
    ...recursos.linhas.filter((l) => l.valor !== 0).map((l) => ({ id: l.id, rotulo: l.rotulo, valor: l.valor, tipo: l.tipo })),
  ];
}

// ---------- sinais ----------

export const rotuloSinal = (config, i) => config.sinais.rotulos[i] || (i === 0 ? 'Sinal no ato' : `Sinal ${i}`);

/** Sinais para o motor: o ato sempre vai (é obrigatório); os demais só se tiverem valor. */
export function sinaisDoMotor(config, sinais = []) {
  return sinais
    .map((x, i) => ({ rotulo: rotuloSinal(config, i), valor: Number(x.valor) || 0, data: x.data }))
    .filter((x, i) => i === 0 || x.valor > 0);
}

/**
 * Data da 1ª mensal logo depois dos sinais: mês seguinte ao último sinal com valor (o ato sempre conta),
 * no mesmo dia de vencimento da 1ª mensal atual (padrão 15), ajustado ao fim do mês.
 * @param sinais [{ valor (número), data }]
 */
export function primeiraMensalAposSinais(sinais = [], primeiroVencimentoAtual = '', diaPadrao = 15) {
  const datas = sinais.filter((x, i) => (i === 0 || Number(x.valor) > 0) && ISO.test(x.data || '')).map((x) => x.data).sort();
  const ultimo = datas[datas.length - 1];
  if (!ultimo) return null;
  const dia = ISO.test(primeiroVencimentoAtual || '') ? Number(primeiroVencimentoAtual.slice(8, 10)) : diaPadrao;
  let a = Number(ultimo.slice(0, 4));
  let m = Number(ultimo.slice(5, 7)) + 1;
  if (m > 12) { m = 1; a += 1; }
  return `${a}-${String(m).padStart(2, '0')}-${String(Math.min(dia, diasNoMes(a, m))).padStart(2, '0')}`;
}

export function podeAdicionarSinal(config, quantidade) {
  return Boolean(config.sinais.permitirAdicionar) && quantidade < Math.max(config.sinais.rotulos.length, Number(config.sinais.maximo) || 0);
}

// ---------- anuais (balões de dezembro) ----------

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Dezembros em que pode haver anual: depois da data da simulação e até a entrega (a trava definitiva).
 * @param entregaISO  data de entrega exata (AAAA-MM-DD), se houver
 * @param mesesAteEntrega  meses até a entrega contando o mês da simulação (usado se não houver data exata)
 */
export function dezembrosDisponiveis(dataSimulacao, { entregaISO, mesesAteEntrega } = {}, dia = 15) {
  const sim = ISO.exec(dataSimulacao || '');
  if (!sim) return [];
  const anoSim = Number(sim[1]);
  let limite; // data máxima (AAAA-MM-DD) para o anual
  if (ISO.test(entregaISO || '')) limite = entregaISO;
  else if (Number.isInteger(Number(mesesAteEntrega)) && String(mesesAteEntrega).trim() !== '') {
    const idx = anoSim * 12 + (Number(sim[2]) - 1) + Number(mesesAteEntrega) - 1; // mês da entrega
    const a = Math.floor(idx / 12);
    const m = (idx % 12) + 1;
    limite = `${a}-${String(m).padStart(2, '0')}-31`;
  } else return [];
  const dd = String(Math.min(Math.max(1, Number(dia) || 15), 31)).padStart(2, '0');
  const saida = [];
  for (let a = anoSim; `${a}-12-${dd}` <= limite; a++) {
    const data = `${a}-12-${dd}`;
    if (data > dataSimulacao) saida.push(data);
  }
  return saida;
}

/** Valida os anuais: só dezembro, só nos dezembros disponíveis, um por ano e até o limite da renda. */
export function validarAnuais(config, anuais = [], { renda, disponiveis = [] } = {}) {
  const limite = renda > 0 ? centavos(renda * config.anuais.limiteRenda) : null;
  const problemas = [];
  const vistos = new Set();
  const linhas = anuais.map((a, i) => {
    const rotulo = `Anual de dez/${(a.data || '').slice(0, 4) || '—'}`;
    const valor = Number(a.valor) || 0;
    const erros = [];
    if (!ISO.test(a.data || '') || a.data.slice(5, 7) !== '12') erros.push('o anual vence somente em dezembro');
    else if (!disponiveis.includes(a.data)) erros.push('fora do período permitido (depois da entrega ou antes da simulação)');
    if (vistos.has((a.data || '').slice(0, 4))) erros.push('já existe um anual neste ano');
    vistos.add((a.data || '').slice(0, 4));
    if (valor > 0 && limite == null) erros.push('informe a renda do cliente para validar o limite');
    if (limite != null && valor > limite) erros.push(`acima do limite de ${brl(limite)} (${num2(config.anuais.limiteRenda * 100)}% da renda)`);
    erros.forEach((e) => problemas.push(`${rotulo}: ${e}.`));
    return { i, rotulo, data: a.data, valor, limite, restante: limite != null ? centavos(limite - valor) : null, erros };
  });
  return { linhas, limite, problemas, total: centavos(linhas.reduce((s, l) => s + l.valor, 0)) };
}

// ---------- campos obrigatórios ----------

/**
 * Campos obrigatórios (definidos no admin) que ainda faltam.
 * @param lidos { renda, parcelaFinanciamento, descontos (de comporDescontos), recursos (de comporRecursos) }
 */
export function pendencias(config, s, lidos = {}) {
  const vazio = (v) => v == null || String(v).trim() === '' || (typeof v === 'number' && !(v > 0));
  const valores = {
    cliente: s.cliente, renda: lidos.renda, ranking: s.ranking, parcelaFinanciamento: lidos.parcelaFinanciamento,
    observacoes: s.observacoes, empreendimento: s.empreendimento, unidade: s.unidade,
  };
  const faltam = Object.entries(CAMPOS_OBRIGATORIOS).filter(([k]) => config.camposObrigatorios[k] && vazio(valores[k])).map(([, r]) => r);
  config.camposAdicionais.forEach((c) => { if (c.obrigatorio && vazio(s.extras?.[c.id])) faltam.push(c.rotulo); });
  (lidos.descontos?.linhas || []).forEach((l) => { if (l.tipo.obrigatorio && !(l.valor > 0)) faltam.push(l.rotulo); });
  (lidos.recursos?.linhas || []).forEach((l) => { if (l.config.obrigatorio && !(l.valor > 0)) faltam.push(l.rotulo); });
  return faltam;
}

// ---------- simulações salvas antes da reestruturação ----------

/** Converte uma simulação do formato antigo (versão 1) sem perder nenhum valor. */
export function migrarSimulacao(d = {}) {
  if (d.versao >= 2) return d;
  const { descontoComercial, descontoPromocional, subsidio, fgts, recursosProprios, financiamento, outros, risco = {}, ...resto } = d;
  const tem = (v) => String(v ?? '').trim() !== '';
  const descontos = {};
  if (tem(descontoComercial)) descontos.desconto_comercial = { ativo: true, modo: 'valor', valor: descontoComercial, rotulo: 'Desconto comercial' };
  if (tem(descontoPromocional)) descontos.desconto_promocional = { ativo: true, modo: 'valor', valor: descontoPromocional, rotulo: 'Desconto promocional' };
  const recursos = {};
  if (tem(financiamento)) recursos.financiamento = { valor: financiamento };
  if (tem(subsidio)) recursos.subsidio_federal = { valor: subsidio, rotulo: 'Subsídio habitacional', tipo: 'subsidio' };
  if (tem(fgts)) recursos.fgts = { valor: fgts };
  if (tem(recursosProprios)) recursos.recursos_proprios = { valor: recursosProprios };
  (outros || []).forEach((o, i) => { if (tem(o.valor)) recursos[`outro_antigo_${i + 1}`] = { valor: o.valor, rotulo: o.rotulo || 'Outro abatimento', tipo: 'outro' }; });
  const { ranking = '', renda = '', parcelaFinanciamento = '', ...riscoResto } = risco;
  return {
    ...resto,
    versao: 2,
    observacoes: resto.observacoes || '',
    extras: resto.extras || {},
    ranking, renda, parcelaFinanciamento,
    bloco: resto.bloco || '', tipologia: resto.tipologia || '', area: resto.area || '',
    descontos, recursos, anuais: [],
    risco: { outrasParcelas: '', referencia: {}, ...riscoResto },
  };
}

const brl = (v) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const num2 = (v) => v.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
