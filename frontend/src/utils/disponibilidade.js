import { normalizar } from './format.js';
import { chaveEntrega } from './entrega.js';

// Busca de unidade tolerante ao jeito de digitar: "bl03 401", "bloco 3", "BL-03", "0401", "terreo 2q"
// encontram "BL03-0401". Sem acento, caixa, hífen ou zero à esquerda. Cada palavra precisa aparecer
// em algum campo (unidade, bloco, planta ou tipo). Código de bloco ("bl3") precisa ser exato, para
// "bloco 1" não trazer também os blocos 10, 11…
const semZeros = (parte) => parte.replace(/(^|[a-z])0+(?=\d)/g, '$1');

const partes = (texto) =>
  normalizar(String(texto ?? ''))
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map(semZeros);

const codigo = (p) => /^[a-z]+\d+$/.test(p); // "bl3": letras + número → compara inteiro

export function termosDeBusca(texto) {
  return normalizar(texto)
    .replace(/\bbloco\b|\bblc\b|\bbl\b/g, ' bl')
    .replace(/\bbl\s*[-.]?\s*(?=\d)/g, 'bl')
    .replace(/\b(apto|apt|ap|unidade|unid|un)\b\.?/g, ' ')
    .split(/\s+/)
    .map(partes)
    .filter((t) => t.length && t.join('') !== 'bl');
}

// O termo (suas partes, em sequência) aparece nas partes do campo.
function contem(campo, termo) {
  for (let i = 0; i + termo.length <= campo.length; i++) {
    if (termo.every((p, j) => (codigo(p) ? campo[i + j] === p : campo[i + j].includes(p)))) return true;
  }
  return false;
}

export function unidadeCombina(u, termos) {
  if (termos.length === 0) return true;
  const campos = [u.identificador, u.bloco, u.tipo_planta, u.tipo].map(partes);
  return termos.every((t) => campos.some((c) => contem(c, t)));
}

// Número curto da unidade para o espelho: "BL03-0401" → "0401".
export const numeroCurto = (identificador = '') => {
  const partes = String(identificador).split(/[-\s/]+/).filter(Boolean);
  return partes.length > 1 ? partes[partes.length - 1] : String(identificador);
};

// Agrupa por bloco e, dentro do bloco, por andar (do mais alto para o térreo), como no espelho de vendas.
export function agruparEspelho(unidades) {
  const blocos = new Map();
  for (const u of unidades) {
    const bloco = u.bloco || 'Sem bloco';
    if (!blocos.has(bloco)) blocos.set(bloco, new Map());
    const andares = blocos.get(bloco);
    const andar = u.andar ?? '—';
    if (!andares.has(andar)) andares.set(andar, []);
    andares.get(andar).push(u);
  }
  const porTexto = (a, b) => String(a).localeCompare(String(b), 'pt-BR', { numeric: true });
  return [...blocos.entries()]
    .sort(([a], [b]) => porTexto(a, b))
    .map(([bloco, andares]) => ({
      bloco,
      andares: [...andares.entries()]
        .sort(([a], [b]) => (typeof a === 'number' && typeof b === 'number' ? b - a : porTexto(b, a)))
        .map(([andar, us]) => ({ andar, unidades: us.sort((x, y) => porTexto(x.identificador, y.identificador)) })),
    }));
}

// Liga o empreendimento do catálogo (?emp=Nome, vindo da página do empreendimento) ao do Bora Vender:
// primeiro pelo nome igual; senão, por um nome cujas palavras contêm as do outro ("Direcional Viva Vida
// Maracanaú" ↔ "Viva Vida Maracanau"), se só houver um. Sem acento, caixa e "s" do plural ("Sabiás" ↔ "Sabiá").
const palavras = (texto) => ` ${normalizar(texto).split(/[^a-z0-9]+/).filter(Boolean).map((p) => p.replace(/s$/, '')).join(' ')} `;
// Nomes do catálogo que no Bora Vender são diferentes demais para ligar sozinhos: catálogo → Bora Vender.
const NOMES_NO_BORA_VENDER = {
  'VIVA NOVA CAUCAIA': 'Direcional Vida Nova Caucaia',
};
const nomeNoBoraVender = Object.fromEntries(
  Object.entries(NOMES_NO_BORA_VENDER).map(([catalogo, bv]) => [palavras(catalogo), bv]),
);

export function acharPorNome(lista, nome) {
  const alvo = palavras(nomeNoBoraVender[palavras(nome)] ?? nome);
  if (!alvo.trim()) return null;
  const igual = lista.find((e) => palavras(e.nome) === alvo);
  if (igual) return igual;
  const parecidos = lista.filter((e) => {
    const outro = palavras(e.nome);
    return outro.includes(alvo) || alvo.includes(outro);
  });
  return parecidos.length === 1 ? parecidos[0] : null;
}

// ---------- escolhas do admin (config do site: `disponibilidade`) ----------
// { ocultos: [id do Bora Vender…], entregas: { [id]: "Jun/2027" } }
const configDisp = (site) => site?.disponibilidade || {};

/** Empreendimentos que o admin deixou aparecer (novos lançamentos aparecem até o admin ocultar). */
export function empreendimentosVisiveis(lista, site) {
  const ocultos = new Set((configDisp(site).ocultos || []).map(String));
  return lista.filter((e) => !ocultos.has(String(e.id)));
}

/** Empreendimento do catálogo do Audaz que corresponde a um do Bora Vender (pelo nome). */
export function catalogoDoBoraVender(emp, catalogo = []) {
  const ligados = catalogo.filter((c) => acharPorNome([emp], c.nome));
  const igual = ligados.find((c) => palavras(c.nome) === palavras(emp.nome));
  return igual || (ligados.length === 1 ? ligados[0] : null);
}

/**
 * Previsão de entrega de um empreendimento do Bora Vender e de onde veio:
 * 1º o que o admin digitou; 2º o que o Bora Vender manda; 3º a entrega cadastrada no catálogo do Audaz.
 */
export function entregaDoEmpreendimento(emp, site, catalogo) {
  const doAdmin = (configDisp(site).entregas || {})[String(emp.id)];
  if (doAdmin && String(doAdmin).trim()) return { texto: String(doAdmin).trim(), origem: 'admin' };
  if (emp.entrega) return { texto: emp.entrega, origem: 'bora' };
  const doCatalogo = catalogoDoBoraVender(emp, catalogo)?.entrega;
  if (doCatalogo && String(doCatalogo).trim()) return { texto: String(doCatalogo).trim(), origem: 'catalogo' };
  return null;
}

const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
/** Mostra a entrega como "jun/2027": "2027-06-30", "31/06/2027", "06/2027", "Junho de 2027"… Só o ano, ou texto
 * que não dá para entender, fica como está. */
export function textoEntrega(texto) {
  const t = String(texto || '').trim();
  const iso = /^(\d{4})-(\d{2})-\d{2}/.exec(t);
  if (iso) return `${MESES_CURTOS[Number(iso[2]) - 1]}/${iso[1]}`;
  if (/^\d{4}$/.test(t)) return t;
  const chave = chaveEntrega(t);
  return chave ? `${MESES_CURTOS[Math.floor(chave / 100) % 100 - 1]}/${Math.floor(chave / 10000)}` : t;
}

// ---------- Simulador Audaz: escolha da unidade ----------
/** Unidades que podem ir para uma simulação: Disponível e Mirror. */
export const ehEscolhivel = (u) => u?.categoria_status === 'disponivel' || normalizar(u?.status || '') === 'mirror';

/**
 * Meses até a entrega como a Direcional conta: do mês da simulação ao mês da entrega, contando o mês atual
 * (simulação em dez/2026, entrega em jun/2027 → dez, jan, fev, mar, abr, mai, jun = 7).
 * Aceita "2027-06-30", "30/06/2027", "jun/2027"… Entrega já passada → 0. Sem data legível → null.
 */
export function mesesAteEntrega(entrega, dataSimulacao) {
  const iso = /^(\d{4})-(\d{2})/.exec(String(entrega || ''));
  let ano, mes;
  if (iso) [ano, mes] = [Number(iso[1]), Number(iso[2])];
  else {
    if (/^\s*\d{4}\s*$/.test(String(entrega || ''))) return null; // só o ano não diz o mês
    const chave = chaveEntrega(entrega);
    if (!chave) return null;
    [ano, mes] = [Math.floor(chave / 10000), Math.floor(chave / 100) % 100];
  }
  const sim = /^(\d{4})-(\d{2})/.exec(String(dataSimulacao || ''));
  if (!sim) return null;
  const diferenca = (ano * 12 + mes) - (Number(sim[1]) * 12 + Number(sim[2]));
  return diferenca < 0 ? 0 : diferenca + 1;
}
