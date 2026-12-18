// Quanto de sinal a mais (somado ao sinal no ato) faria o plano entrar na política do ranking.
// Não há conta nova: para cada valor testado roda o próprio motor financeiro (simular) e a própria
// análise de risco (analisarRisco) e procura o menor valor que deixa a situação "dentro".
// Mais sinal só diminui o saldo, a parcela e o pró-soluto, então a busca é binária.

import { simular } from './motorFinanceiro.js';
import { analisarRisco, focoNoLinear } from './analiseRisco.js';

const centavos = (v) => Math.round(v * 100) / 100;

/**
 * @param motor    entrada de simular() (a mesma usada na tela)
 * @param cliente  { ranking, renda, parcelaFinanciamento, outrasParcelas }
 * @param config   políticas (politicasDoSite)
 * @param soLinear true quando o escalonado está oculto (avalia só o linear)
 * @returns null (já está dentro ou faltam dados) ·
 *          { motivo } quando sinal não resolve ·
 *          { adicional, atoNovo, parcela, indicadores }
 */
export function sinalNecessario(motor, cliente, config, { soLinear = false } = {}) {
  const avaliar = (extra) => {
    const sinais = (motor.sinais || []).map((s, i) => (i === 0 ? { ...s, valor: centavos((Number(s.valor) || 0) + extra) } : s));
    const r = simular({ ...motor, sinais });
    if (!r.ok) return { r, a: null, dentro: false };
    const completa = analisarRisco(r, cliente, config);
    const a = soLinear ? focoNoLinear(completa) : completa;
    return { r, a, dentro: a.resumo === 'dentro' };
  };

  const atual = avaliar(0);
  if (!atual.a || !atual.a.completo || atual.dentro) return null;

  const pol = config.politicas[cliente.ranking];
  if (cliente.ranking === 'nao_elegivel') {
    return { motivo: `Não elegível não parcela pró-soluto: o sinal teria de quitar todo o saldo (${fmt(atual.r.saldo)}).` };
  }
  if (pol && atual.r.quantidadeParcelas > pol.prazoMax) {
    return { motivo: `O prazo de ${atual.r.quantidadeParcelas}x passa do máximo do ranking (${pol.prazoMax}x): sinal não resolve, reduza o prazo.` };
  }

  // maior extra possível: deixar ao menos 1 centavo de saldo para parcelar
  let hi = centavos(atual.r.saldo - 0.01);
  if (hi <= 0 || !avaliar(hi).dentro) {
    return { motivo: 'Nem quitando quase todo o saldo com sinal o plano entra na política: revise renda, financiamento ou ranking.' };
  }
  let lo = 0;
  while (hi - lo > 0.01) {
    const meio = centavos((lo + hi) / 2);
    if (meio <= lo || meio >= hi) break;
    if (avaliar(meio).dentro) hi = meio; else lo = meio;
  }
  // arredonda para cima em reais (mais sinal nunca piora)
  const adicional = Math.ceil(hi);
  const final = avaliar(adicional);
  return {
    adicional,
    atoNovo: centavos((Number(motor.sinais?.[0]?.valor) || 0) + adicional),
    parcela: final.r.linear.parcela,
    indicadores: final.a.indicadores,
  };
}

const fmt = (v) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
