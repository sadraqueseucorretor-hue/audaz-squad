import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import Logo from '../components/Logo.jsx';
import BuscaEmpreendimento from '../components/BuscaEmpreendimento.jsx';
import EscolherUnidade from '../components/EscolherUnidade.jsx';
import AnaliseRisco from '../components/AnaliseRisco.jsx';
import PoliticasRanking from '../components/PoliticasRanking.jsx';
import RiscoResumo from '../components/RiscoResumo.jsx';
import CompartilharPlano from '../components/CompartilharPlano.jsx';
import { abrirPlano, compartilharPlano, listarEmpreendimentosBV } from '../services/api.js';
import { linkDoPlano, resumoDoPlano } from '../utils/compartilhar.js';
import { sinalNecessario } from '../utils/sinalNecessario.js';
import {
  acharPorNome, empreendimentosVisiveis, entregaDoEmpreendimento, mesesAteEntrega, textoEntrega,
} from '../utils/disponibilidade.js';
import { useDados } from '../context/DadosContext.jsx';
import { tituloDaAba } from '../utils/tituloAba.js';
import { simular, somarMeses } from '../utils/motorFinanceiro.js';
import { analisarRisco, focoNoLinear, politicasDoSite } from '../utils/analiseRisco.js';
import {
  SECOES, abatimentosDoMotor, comporDescontos, comporRecursos, configDoSimulador, dezembrosDisponiveis,
  migrarSimulacao, pendencias, podeAdicionarSinal, primeiraMensalAposSinais, rotuloSinal, sinaisDoMotor, validarAnuais,
} from '../utils/regrasProposta.js';
import '../styles/simulador-audaz.css';

// Simulador próprio do Audaz: a tela só coleta os dados e exibe; todas as contas ficam no
// motor financeiro (utils/motorFinanceiro.js), as regras da proposta em utils/regrasProposta.js
// e a avaliação do cliente em utils/analiseRisco.js. As simulações salvas ficam neste navegador.

const CHAVE_SALVAS = 'audaz-simulacoes-v1';

const brl = (v) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const pct = (v, casas = 2) => `${((Number(v) || 0) * 100).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas })}%`;
const dataBR = (iso) => (iso ? iso.split('-').reverse().join('/') : '—');
const ehISO = (t) => /^\d{4}-\d{2}-\d{2}$/.test(t || '');
/** "274.700,00" / "274700" / "274700.5" → número. */
export function lerNumero(texto) {
  const t = String(texto ?? '').trim().replace(/[R$\s%]/g, '');
  if (!t) return 0;
  const normal = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t;
  const n = Number(normal);
  return Number.isFinite(n) ? n : 0;
}
const lerOuNulo = (t) => (String(t ?? '').trim() ? lerNumero(t) : null);
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const mesAno = (iso) => (iso ? `${MESES[Number(iso.slice(5, 7)) - 1]}/${iso.slice(0, 4)}` : '—');
/** 4 faixas → "40% · 30% · 20% · 10%" */
const pesosTexto = (f) => Array.from({ length: f }, (_, k) => `${Math.round(((f - k) * 1000) / (f * (f + 1) / 2)) / 10}%`.replace('.', ',')).join(' · ');
const hojeISO = () => new Date().toLocaleDateString('sv-SE'); // AAAA-MM-DD no fuso local

function simulacaoNova(config) {
  const hoje = hojeISO();
  const dia15 = `${hoje.slice(0, 8)}15`;
  return {
    versao: 2,
    nome: '',
    // 1. cliente
    cliente: '', renda: '', ranking: '', parcelaFinanciamento: '', observacoes: '', extras: {}, dataSimulacao: hoje,
    // 2. empreendimento e unidade (escolha pela disponibilidade do Bora Vender)
    empreendimento: '', empreendimentoId: '', unidade: '', unidadeId: '', bloco: '', tipologia: '', area: '',
    entregaData: '', valorImovel: '',
    // 3-4. descontos comerciais e recursos de pagamento, por id do item configurado no admin
    descontos: {}, recursos: {},
    // 5. ato e sinais (4 fixos) e anuais de dezembro
    sinais: Array.from({ length: Math.max(1, config.sinais.rotulos.length) }, (_, i) => ({ valor: '', data: i === 0 ? hoje : somarMeses(hoje, i) })),
    anuais: [],
    // 6. parcelamento
    prazo: config.prazoPadrao, prazoPersonalizado: '', primeiroVencimento: somarMeses(dia15, 1), mesesAteEntrega: '',
    taxaPre: '0,5', taxaPos: '1,5', faixas: config.faixasPadrao,
    verEscalonado: false, // o foco é o linear: o escalonado só aparece quando o plano precisa
    // análise de risco (módulo separado): outras parcelas e comparação de homologação
    risco: { outrasParcelas: '', referencia: {} },
  };
}

/** Lê o formulário: descontos, recursos e anuais (regras) e a entrada do motor financeiro. */
function lerProposta(s, config) {
  const valorOriginal = lerNumero(s.valorImovel);
  const estadoDescontos = Object.fromEntries(Object.entries(s.descontos || {}).map(([id, e]) => [id, {
    ...e, valor: lerNumero(e.valor), percentual: lerNumero(e.percentual),
  }]));
  const descontos = comporDescontos(config, estadoDescontos, valorOriginal);
  const recursos = comporRecursos(config, Object.fromEntries(Object.entries(s.recursos || {}).map(([id, e]) => [id, { ...e, valor: lerNumero(e.valor) }])));
  const renda = lerOuNulo(s.renda);
  const entregaISO = ehISO(s.entregaData) ? s.entregaData : null;
  const disponiveis = config.anuais.habilitado
    ? dezembrosDisponiveis(s.dataSimulacao, { entregaISO, mesesAteEntrega: s.mesesAteEntrega }, config.anuais.dia) : [];
  const anuais = validarAnuais(config, (s.anuais || []).map((a) => ({ data: a.data, valor: lerNumero(a.valor) })), { renda, disponiveis });
  const motor = {
    valorImovel: valorOriginal,
    abatimentos: abatimentosDoMotor(descontos, recursos),
    sinais: sinaisDoMotor(config, (s.sinais || []).map((x) => ({ valor: lerNumero(x.valor), data: x.data }))),
    anuais: anuais.linhas.map((l) => ({ rotulo: l.rotulo, valor: l.valor, data: l.data })),
    quantidadeParcelas: s.prazo === 'outro' ? lerNumero(s.prazoPersonalizado) : Number(s.prazo),
    primeiroVencimento: s.primeiroVencimento,
    dataSimulacao: s.dataSimulacao,
    mesesAteEntrega: s.mesesAteEntrega,
    taxas: { pre: lerNumero(s.taxaPre) / 100, pos: lerNumero(s.taxaPos) / 100 },
    faixasEscalonado: Number(s.faixas) || 1,
  };
  return { valorOriginal, descontos, recursos, renda, parcelaFinanciamento: lerOuNulo(s.parcelaFinanciamento), disponiveis, anuais, motor };
}

function lerSalvas() {
  try {
    const l = JSON.parse(localStorage.getItem(CHAVE_SALVAS));
    return Array.isArray(l) ? l : [];
  } catch {
    return [];
  }
}
function gravarSalvas(lista) {
  try {
    localStorage.setItem(CHAVE_SALVAS, JSON.stringify(lista));
    return true;
  } catch {
    return false;
  }
}

export default function SimuladorAudaz() {
  const navigate = useNavigate();
  const { site, empreendimentos: catalogo } = useDados();
  const config = useMemo(() => configDoSimulador(site), [site]);
  const configRisco = useMemo(() => politicasDoSite(site), [site]);
  const [params] = useSearchParams();
  const nomeVindo = params.get('emp') || '';
  const [s, setS] = useState(() => simulacaoNova(configDoSimulador(site)));
  // Empreendimentos do Bora Vender (os que o admin deixou aparecer na Disponibilidade).
  const [listaBV, setListaBV] = useState(null);
  const [erroBV, setErroBV] = useState(false);
  const [escolhendo, setEscolhendo] = useState(null); // empreendimento com a janela de unidades aberta
  const [idAtual, setIdAtual] = useState(null);
  const [salvas, setSalvas] = useState(lerSalvas);
  const [comparar, setComparar] = useState([]);
  const [verMemoria, setVerMemoria] = useState(false);
  const [verRisco, setVerRisco] = useState(false); // análise de risco completa (recolhida)
  const [aviso, setAviso] = useState('');
  // Plano compartilhado por link (/plano/:token): abre só para ver; EDITAR PLANO libera o formulário.
  const { token } = useParams();
  const [plano, setPlano] = useState(token ? { carregando: true } : null);
  const [editando, setEditando] = useState(!token);
  const [compartilhando, setCompartilhando] = useState(null);
  const [ultimo, setUltimo] = useState(null); // última versão compartilhada: { token, versao, link, json }

  useEffect(() => {
    document.title = tituloDaAba(site, 'Simulador Audaz');
  }, [site]);

  useEffect(() => {
    setUltimo(null);
    if (!token) { setPlano(null); setEditando(true); return undefined; }
    let vivo = true;
    setPlano({ carregando: true });
    setEditando(false);
    abrirPlano(token)
      .then((p) => {
        if (!vivo) return;
        const dados = { ...simulacaoNova(config), ...migrarSimulacao(p.dados || {}) };
        setS(dados);
        setIdAtual(null);
        setVerMemoria(true);
        setUltimo({ token: p.token, versao: p.versao, link: linkDoPlano(p.token), json: JSON.stringify(dados) });
        setPlano({ ...p, inicial: dados });
      })
      .catch((e) => vivo && setPlano({
        erro: e.status === 410 ? 'Este link foi revogado e não está mais disponível.'
          : e.status === 404 ? 'Link de plano não encontrado. Confira se o endereço está completo.'
            : 'Não foi possível abrir o plano agora. Tente de novo em instantes.',
      }));
    return () => { vivo = false; };
  }, [token]); // eslint-disable-line react-hooks/exhaustive-deps

  // Planos compartilhados têm dados do cliente: fora dos buscadores.
  useEffect(() => {
    if (!token) return undefined;
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow';
    document.head.appendChild(meta);
    return () => meta.remove();
  }, [token]);

  useEffect(() => {
    listarEmpreendimentosBV().then(setListaBV).catch(() => setErroBV(true));
  }, []);
  const empreendimentos = useMemo(() => empreendimentosVisiveis(listaBV || [], site), [listaBV, site]);
  const entregaDe = (e) => entregaDoEmpreendimento(e, site, catalogo);

  // Vindo da página de um empreendimento (?emp=Nome): escolhe o empreendimento e já abre as unidades.
  useEffect(() => {
    if (!nomeVindo || !listaBV) return;
    const achado = acharPorNome(empreendimentos, nomeVindo);
    if (achado) escolherEmpreendimento(String(achado.id));
    else setS((x) => ({ ...x, empreendimento: nomeVindo }));
  }, [listaBV]); // eslint-disable-line react-hooks/exhaustive-deps

  // Meses até a entrega saem da data de entrega (da unidade ou do empreendimento) e da data da simulação.
  useEffect(() => {
    const meses = mesesAteEntrega(s.entregaData, s.dataSimulacao);
    if (meses != null) setS((x) => (String(x.mesesAteEntrega) === String(meses) ? x : { ...x, mesesAteEntrega: String(meses) }));
  }, [s.entregaData, s.dataSimulacao]);

  function escolherEmpreendimento(id) {
    const emp = empreendimentos.find((e) => String(e.id) === String(id));
    if (!emp) return;
    setS((x) => ({
      ...x, empreendimentoId: String(emp.id), empreendimento: emp.nome, unidade: '', unidadeId: '',
      bloco: '', tipologia: '', area: '', entregaData: entregaDe(emp)?.texto || '',
    }));
    setEscolhendo(emp);
  }
  function escolherUnidade(u) {
    setS((x) => ({
      ...x,
      unidadeId: String(u.id),
      unidade: u.identificador,
      bloco: u.bloco || '',
      tipologia: u.tipo_planta || '',
      area: u.area_privativa != null ? String(u.area_privativa).replace('.', ',') : '',
      valorImovel: typeof u.valor_final_kit === 'number'
        ? u.valor_final_kit.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        : x.valorImovel,
      entregaData: u.entrega || x.entregaData,
    }));
    setEscolhendo(null);
    setAviso(typeof u.valor_final_kit === 'number' ? '' : 'Essa unidade não tem valor no Bora Vender: confira o valor original.');
  }
  const empEscolhido = empreendimentos.find((e) => String(e.id) === s.empreendimentoId);

  const lido = useMemo(() => lerProposta(s, config), [s, config]);
  const r = useMemo(() => simular(lido.motor), [lido]);
  // Regras da proposta que impedem o cálculo (limites dos descontos e dos anuais).
  const bloqueios = [...lido.descontos.problemas, ...lido.anuais.problemas];
  const ok = r.ok && bloqueios.length === 0;
  const faltam = pendencias(config, s, lido);
  // Escalonado oculto por padrão (o foco é o linear); se o admin esconder o linear, ele sempre aparece.
  const comEscalonado = !config.mostrarLinear || Boolean(s.verEscalonado);
  const alternarEscalonado = () => setS((x) => ({ ...x, verEscalonado: !x.verEscalonado }));
  // Mesma análise do painel de risco, para o resumo compartilhado.
  const outrasParcelas = lerNumero(s.risco?.outrasParcelas);
  const analise = useMemo(() => {
    const a = analisarRisco(r, { ranking: s.ranking, renda: lido.renda, parcelaFinanciamento: lido.parcelaFinanciamento, outrasParcelas }, configRisco);
    const v = comEscalonado ? a : focoNoLinear(a);
    return { ...v, alertas: [...v.alertas, ...lido.anuais.problemas.map((texto) => ({ nivel: 'alto', tipo: 'anual', texto }))] };
  }, [r, s.ranking, lido, outrasParcelas, configRisco, comEscalonado]);
  // Fora da política: quanto de sinal a mais (no ato) faria entrar — mesmo motor e mesma análise.
  const sugestaoSinal = useMemo(() => (ok && analise.resumo === 'fora'
    ? sinalNecessario(lido.motor, { ranking: s.ranking, renda: lido.renda, parcelaFinanciamento: lido.parcelaFinanciamento, outrasParcelas }, configRisco, { soLinear: !comEscalonado })
    : null), [ok, analise.resumo, lido, s.ranking, outrasParcelas, configRisco, comEscalonado]);
  const usarSinal = (valor) => mudaSinal(0, 'valor', valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

  const muda = (campo) => (e) => setS((x) => ({ ...x, [campo]: e.target.value }));
  const mudaLista = (lista, i, campo, valor) =>
    setS((x) => ({ ...x, [lista]: x[lista].map((it, k) => (k === i ? { ...it, [campo]: valor } : it)) }));
  const mudaItem = (grupo, id, campo, valor) =>
    setS((x) => ({ ...x, [grupo]: { ...x[grupo], [id]: { ...(x[grupo]?.[id] || {}), [campo]: valor } } }));

  // Ao mexer nos sinais, a 1ª mensal vai para o mês seguinte ao último sinal com valor (mesmo dia).
  const comPrimeiraAjustada = (x) => {
    const pv = primeiraMensalAposSinais(x.sinais.map((y) => ({ valor: lerNumero(y.valor), data: y.data })), x.primeiroVencimento);
    return pv && pv !== x.primeiroVencimento ? { ...x, primeiroVencimento: pv } : x;
  };
  const mudaSinal = (i, campo, valor) =>
    setS((x) => comPrimeiraAjustada({ ...x, sinais: x.sinais.map((it, k) => (k === i ? { ...it, [campo]: valor } : it)) }));

  function adicionarSinal() {
    setS((x) => {
      const ultimo = x.sinais[x.sinais.length - 1]?.data;
      return { ...x, sinais: [...x.sinais, { valor: '', data: ultimo ? somarMeses(ultimo, 1) : hojeISO() }] };
    });
  }
  const removerSinal = (i) => setS((x) => comPrimeiraAjustada({ ...x, sinais: x.sinais.filter((_, k) => k !== i) }));
  const anosUsados = new Set(s.anuais.map((a) => a.data));
  const proximoDezembro = lido.disponiveis.find((d) => !anosUsados.has(d));
  const adicionarAnual = () => proximoDezembro && setS((x) => ({ ...x, anuais: [...x.anuais, { data: proximoDezembro, valor: '' }] }));
  const removerAnual = (i) => setS((x) => ({ ...x, anuais: x.anuais.filter((_, k) => k !== i) }));

  // A 1ª parcela precisa vir depois do último sinal: sugere o dia 15 do mês seguinte a ele.
  const ultimoSinal = lido.motor.sinais.map((x) => x.data).filter(ehISO).sort().pop();
  const sugestaoPrimeira = ultimoSinal && s.primeiroVencimento <= ultimoSinal ? somarMeses(`${ultimoSinal.slice(0, 8)}15`, 1) : null;

  function salvar(comoCopia = false) {
    const nome = s.nome.trim() || [s.cliente, s.unidade].filter(Boolean).join(' · ') || 'Simulação sem nome';
    const id = !comoCopia && idAtual ? idAtual : String(Date.now());
    const nomeFinal = comoCopia && idAtual ? `${nome} (cópia)` : nome;
    const registro = { id, nome: nomeFinal, salvoEm: new Date().toISOString(), dados: { ...s, nome: nomeFinal } };
    const lista = [registro, ...salvas.filter((x) => x.id !== id)];
    if (!gravarSalvas(lista)) return setAviso('Não foi possível salvar neste navegador.');
    setSalvas(lista);
    setIdAtual(id);
    setS(registro.dados);
    setAviso(comoCopia ? 'Cópia salva.' : 'Simulação salva neste navegador.');
  }
  function abrir(reg) {
    setS({ ...simulacaoNova(config), ...migrarSimulacao(reg.dados) });
    setIdAtual(reg.id);
    setAviso(`Aberta: ${reg.nome}`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function excluir(id) {
    const lista = salvas.filter((x) => x.id !== id);
    gravarSalvas(lista);
    setSalvas(lista);
    setComparar((c) => c.filter((x) => x !== id));
    if (idAtual === id) setIdAtual(null);
  }
  // ---------- compartilhar ----------
  const jsonAtual = JSON.stringify(s);
  const alterado = !ultimo || ultimo.json !== jsonAtual;
  const origem = token || ultimo?.token || null; // compartilhar de novo cria a próxima versão da mesma cadeia
  function gerarLink() {
    if (ultimo && !alterado) return Promise.resolve(ultimo); // nada mudou: o mesmo link
    return compartilharPlano(s, origem).then((res) => {
      const u = { ...res, link: linkDoPlano(res.token), json: jsonAtual };
      setUltimo(u);
      return u;
    });
  }
  const textoDoPlano = (res) => resumoDoPlano({
    s, r, lido, risco: analise, rotuloRanking: configRisco.politicas[s.ranking]?.rotulo,
    mostrarLinear: config.mostrarLinear, mostrarEscalonado: comEscalonado, sugestaoSinal, link: res.link, atualizado: res.versao > 1, versao: res.versao,
  });
  function fecharCompartilhar(estado) {
    setCompartilhando(null);
    // gerente que editou e devolveu: a tela passa a mostrar a versão nova
    if (token && estado?.token && estado.token !== token) navigate(`/plano/${estado.token}`);
  }

  function nova() {
    if (token) return navigate('/simulador/audaz');
    setS(simulacaoNova(config));
    setIdAtual(null);
    setAviso('');
  }
  const alternarComparar = (id) =>
    setComparar((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id].slice(-3)));

  const voltar = () => (window.history.state?.idx > 0 ? navigate(-1) : navigate('/'));
  const entregaTexto = s.entregaData ? textoEntrega(s.entregaData) : '';
  const mesesCalc = mesesAteEntrega(s.entregaData, s.dataSimulacao);

  // ---------- seções do formulário (a ordem vem do admin) ----------
  const secoes = {
    cliente: (n) => (
      <Bloco key="cliente" id="secao-cliente" n={n} titulo={SECOES.cliente} ajuda="Quem é o cliente e o ranking comercial dele. O ranking alimenta a análise de risco — não é aprovação bancária.">
        <div className="sim__campos sim__campos--2">
          <Campo rotulo={obrig(config, 'cliente', 'Nome do cliente')}><input value={s.cliente} onChange={muda('cliente')} /></Campo>
          <Dinheiro rotulo={obrig(config, 'renda', 'Renda bruta mensal')} valor={s.renda} onChange={muda('renda')} />
          <Campo rotulo="Data da simulação"><input type="date" value={s.dataSimulacao} onChange={muda('dataSimulacao')} /></Campo>
          <Dinheiro rotulo={obrig(config, 'parcelaFinanciamento', 'Parcela do financiamento')} valor={s.parcelaFinanciamento} onChange={muda('parcelaFinanciamento')} />
          <Dinheiro rotulo="Outras parcelas mensais do cliente" valor={s.risco?.outrasParcelas || ''} onChange={(e) => setS((x) => ({ ...x, risco: { ...x.risco, outrasParcelas: e.target.value } }))} />
          {config.camposAdicionais.map((c) => (
            <Campo key={c.id} rotulo={`${c.rotulo}${c.obrigatorio ? ' *' : ''}`}>
              <input value={s.extras?.[c.id] || ''} onChange={(e) => setS((x) => ({ ...x, extras: { ...x.extras, [c.id]: e.target.value } }))} />
            </Campo>
          ))}
        </div>
        <PoliticasRanking
          politicas={configRisco.politicas}
          valor={s.ranking}
          onEscolher={(ranking) => setS((x) => ({ ...x, ranking }))}
          rotulo={obrig(config, 'ranking', 'Ranking do cliente')}
        />
        <Campo rotulo={obrig(config, 'observacoes', 'Observações')}><textarea rows={2} value={s.observacoes} onChange={muda('observacoes')} /></Campo>
      </Bloco>
    ),

    imovel: (n) => (
      <Bloco key="imovel" id="secao-imovel" n={n} titulo={SECOES.imovel} ajuda="Escolha o empreendimento: abre a disponibilidade para escolher a unidade, que traz bloco, tipologia, área, entrega e valor.">
        <div className="sim__campos sim__campos--imovel">
          {listaBV && !erroBV ? (
            <BuscaEmpreendimento
              id="sim-emp"
              rotulo={obrig(config, 'empreendimento', 'Empreendimento')}
              empreendimentos={empreendimentos}
              selecionado={s.empreendimentoId}
              onEscolher={escolherEmpreendimento}
              textoInicial={s.empreendimento}
              entregaDe={entregaDe}
            />
          ) : (
            <Campo rotulo={obrig(config, 'empreendimento', 'Empreendimento')}>
              <input value={s.empreendimento} onChange={muda('empreendimento')} placeholder={erroBV ? '' : 'Carregando empreendimentos…'} />
            </Campo>
          )}
          <div className="campo">
            <label htmlFor="sim-unidade">{obrig(config, 'unidade', 'Unidade')}</label>
            <div className="sim__unidade">
              <input id="sim-unidade" value={s.unidade} onChange={(e) => setS((x) => ({ ...x, unidade: e.target.value, unidadeId: '' }))} placeholder="ex.: BL03-0401" />
              {empEscolhido && (
                <button type="button" className="btn btn--ghost" onClick={() => setEscolhendo(empEscolhido)}>
                  <Icon name="grid" size={16} /> {s.unidadeId ? 'Trocar' : 'Escolher'}
                </button>
              )}
            </div>
          </div>
        </div>
        <div className="sim__campos">
          <Campo rotulo="Bloco"><input value={s.bloco} onChange={muda('bloco')} /></Campo>
          <Campo rotulo="Tipologia"><input value={s.tipologia} onChange={muda('tipologia')} /></Campo>
          <Campo rotulo="Área privativa (m²)"><input inputMode="decimal" value={s.area} onChange={muda('area')} /></Campo>
          <Campo rotulo="Data prevista de entrega">
            <input type="date" value={ehISO(s.entregaData) ? s.entregaData : ''} onChange={muda('entregaData')} />
            {s.entregaData && !ehISO(s.entregaData) && <small>previsão: {entregaTexto}</small>}
          </Campo>
          <Dinheiro rotulo="Valor original da unidade" valor={s.valorImovel} onChange={muda('valorImovel')} destaque />
        </div>
        {s.entregaData && (
          <p className="sim__entrega">
            <Icon name="key" size={15} /> Entrega {entregaTexto}
            {mesesCalc != null && ` · ${mesesCalc} meses até a entrega, contando o mês atual`} · alimenta a correção pré/pós-chaves
          </p>
        )}
        <Faixa itens={[
          ['Valor original', brl(lido.valorOriginal)],
          ['Descontos comerciais', `− ${brl(lido.descontos.total)}`],
          ['Valor após os descontos', brl(lido.descontos.valorFinal), true],
        ]} />
      </Bloco>
    ),

    descontos: (n) => (
      <Bloco key="descontos" id="secao-descontos" n={n} titulo={SECOES.descontos} ajuda="Abatem do valor original e formam o valor final da unidade. Subsídio, FGTS e financiamento não são descontos (ficam na composição financeira).">
        <div className="sim-desc">
          {lido.descontos.linhas.map((l) => {
            const e = s.descontos[l.id] || {};
            const t = l.tipo;
            return (
              <div key={l.id} className={`sim-desc__linha${l.ativo ? '' : ' off'}`}>
                <label className="sim-desc__nome">
                  <input type="checkbox" checked={l.ativo} onChange={(ev) => mudaItem('descontos', l.id, 'ativo', ev.target.checked)} />
                  <span>{l.rotulo}{t.obrigatorio && ' *'}{l.legado && <small> (item desativado no admin)</small>}</span>
                </label>
                <div className="sim-desc__valor">
                  {t.modo === 'ambos' && (
                    <div className="sim-desc__modo" role="group" aria-label={`Tipo do ${l.rotulo}`}>
                      <button type="button" aria-pressed={l.modo === 'valor'} onClick={() => mudaItem('descontos', l.id, 'modo', 'valor')}>R$</button>
                      <button type="button" aria-pressed={l.modo === 'percentual'} onClick={() => mudaItem('descontos', l.id, 'modo', 'percentual')}>%</button>
                    </div>
                  )}
                  {l.modo === 'percentual' ? (
                    <label className="sim-desc__pct">
                      <input inputMode="decimal" placeholder="0,00" value={e.percentual || ''} disabled={!l.ativo} onChange={(ev) => mudaItem('descontos', l.id, 'percentual', ev.target.value)} aria-label={`${l.rotulo} (%)`} />%
                      <span>= {brl(l.valor)}</span>
                    </label>
                  ) : (
                    <DinheiroCurto valor={e.valor || ''} disabled={!l.ativo} onChange={(v) => mudaItem('descontos', l.id, 'valor', v)} rotulo={l.rotulo} />
                  )}
                </div>
                <input className="sim-desc__descricao" placeholder="Descrição (opcional)" value={e.descricao || ''} disabled={!l.ativo} onChange={(ev) => mudaItem('descontos', l.id, 'descricao', ev.target.value)} aria-label={`Descrição do ${l.rotulo}`} />
                {(t.limiteValor != null || t.limitePercentual != null) && (
                  <small className="sim-desc__limite">Limite: {[t.limiteValor != null && brl(t.limiteValor), t.limitePercentual != null && `${String(t.limitePercentual).replace('.', ',')}% do valor original`].filter(Boolean).join(' ou ')}</small>
                )}
              </div>
            );
          })}
        </div>
        {lido.descontos.problemas.length > 0 && <ul className="sim__erros">{lido.descontos.problemas.map((p) => <li key={p}>{p}</li>)}</ul>}
        <Faixa itens={[
          ['Total de descontos', brl(lido.descontos.total)],
          ['Valor final da unidade', brl(lido.descontos.valorFinal), true],
        ]} />
      </Bloco>
    ),

    composicao: (n) => (
      <Bloco key="composicao" id="secao-composicao" n={n} titulo={SECOES.composicao} ajuda="Recursos que pagam parte do valor final e reduzem a entrada. ENTRADA = valor final − financiamento − subsídios − FGTS − outros recursos.">
        <div className="sim__campos">
          {lido.recursos.linhas.map((l) => (
            <Dinheiro
              key={l.id}
              rotulo={`${l.rotulo}${l.config.obrigatorio ? ' *' : ''}${l.legado ? ' (desativado no admin)' : ''}`}
              valor={s.recursos[l.id]?.valor || ''}
              onChange={(e) => mudaItem('recursos', l.id, 'valor', e.target.value)}
            />
          ))}
        </div>
        <Faixa itens={[
          ['Valor final da unidade', brl(lido.descontos.valorFinal)],
          ['Recursos de pagamento', `− ${brl(lido.recursos.total)}`],
          ['Entrada', brl(r.composicao.entrada), true, r.composicao.entrada < 0],
        ]} />
        <details className="sim-memoria">
          <summary>Memória de cálculo da entrada</summary>
          <table><tbody>
            <tr><td>Valor original da unidade</td><td>{brl(lido.valorOriginal)}</td></tr>
            {lido.descontos.linhas.filter((l) => l.valor).map((l) => <tr key={l.id}><td>− {l.rotulo}{l.modo === 'percentual' ? ` (${String(l.percentual).replace('.', ',')}%)` : ''}</td><td>{brl(l.valor)}</td></tr>)}
            <tr className="forte"><td>= Valor final da unidade</td><td>{brl(lido.descontos.valorFinal)}</td></tr>
            {lido.recursos.linhas.filter((l) => l.valor).map((l) => <tr key={l.id}><td>− {l.rotulo}</td><td>{brl(l.valor)}</td></tr>)}
            <tr className="forte"><td>= Entrada</td><td>{brl(r.composicao.entrada)}</td></tr>
          </tbody></table>
        </details>
      </Bloco>
    ),

    sinais: (n) => (
      <Bloco key="sinais" id="secao-sinais" n={n} titulo={SECOES.sinais} ajuda="Os sinais abatem da entrada nas datas reais de vencimento. O sinal no ato é obrigatório. O prazo das parcelas não muda com a quantidade de sinais.">
        {s.sinais.map((x, i) => (
          <div key={i} className="sim__linha">
            <Dinheiro rotulo={i === 0 ? `${rotuloSinal(config, 0)} (obrigatório)` : rotuloSinal(config, i)} valor={x.valor} onChange={(e) => mudaSinal(i, 'valor', e.target.value)} />
            <Campo rotulo="Vencimento"><input type="date" value={x.data} onChange={(e) => mudaSinal(i, 'data', e.target.value)} /></Campo>
            {i >= config.sinais.rotulos.length ? (
              <button type="button" className="sim__remover" aria-label={`Remover ${rotuloSinal(config, i)}`} onClick={() => removerSinal(i)}><Icon name="close" size={16} /></button>
            ) : <span className="sim__remover sim__remover--vazio" />}
          </div>
        ))}
        {podeAdicionarSinal(config, s.sinais.length) && <button type="button" className="sim__adicionar" onClick={adicionarSinal}>+ Adicionar sinal</button>}

        {config.anuais.habilitado && (
          <div className="sim-anuais">
            <h3><Icon name="calendar" size={16} /> Anuais (dezembro)</h3>
            <p className="sim__ajuda">
              Só em dezembro e só até a entrega. Cada anual vale até {Math.round(config.anuais.limiteRenda * 100)}% da renda
              {lido.anuais.limite != null ? ` (${brl(lido.anuais.limite)})` : ' — informe a renda em Dados do cliente'}. O valor sai do saldo a parcelar.
            </p>
            {s.anuais.map((a, i) => {
              const l = lido.anuais.linhas[i];
              const opcoes = [...new Set([a.data, ...lido.disponiveis])].filter(Boolean).sort();
              return (
                <div key={i} className="sim__linha sim-anuais__linha">
                  <Campo rotulo="Dezembro">
                    <select value={a.data} onChange={(e) => mudaLista('anuais', i, 'data', e.target.value)}>
                      {opcoes.map((d) => <option key={d} value={d} disabled={!lido.disponiveis.includes(d)}>{dataBR(d)}{lido.disponiveis.includes(d) ? '' : ' (indisponível)'}</option>)}
                    </select>
                  </Campo>
                  <Dinheiro rotulo="Valor do anual" valor={a.valor} onChange={(e) => mudaLista('anuais', i, 'valor', e.target.value)} />
                  <button type="button" className="sim__remover" aria-label={`Remover anual de ${dataBR(a.data)}`} onClick={() => removerAnual(i)}><Icon name="close" size={16} /></button>
                  {l && (
                    <small className={`sim-anuais__info${l.erros.length ? ' erro' : ''}`}>
                      {l.erros.length ? l.erros.join(' · ') : l.limite != null ? `Limite ${brl(l.limite)} · ainda pode usar ${brl(l.restante)}` : ''}
                    </small>
                  )}
                </div>
              );
            })}
            {lido.disponiveis.length === 0 ? (
              <p className="sim__nota">Não há dezembro disponível antes da entrega{s.entregaData || String(s.mesesAteEntrega).trim() ? '' : ' (informe a entrega)'}: anual indisponível.</p>
            ) : proximoDezembro ? (
              <button type="button" className="sim__adicionar" onClick={adicionarAnual}>+ Anual em {dataBR(proximoDezembro)}</button>
            ) : <p className="sim__nota">Todos os dezembros disponíveis já têm anual.</p>}
          </div>
        )}

        <div className="sim__total sim__total--triplo">
          <div><span>Total de sinais</span><strong>{brl(r.totalSinais)}</strong></div>
          <div><span>Total de anuais</span><strong>{brl(r.totalAnuais)}</strong></div>
          <div><span>Saldo da entrada (a parcelar)</span><strong className={r.saldo < 0 ? 'neg' : ''}>{brl(r.saldo)}</strong></div>
        </div>
      </Bloco>
    ),

    parcelamento: (n) => (
      <Bloco key="parcelamento" id="secao-parcelamento" n={n} titulo={SECOES.parcelamento} ajuda="O prazo é independente dos sinais: 84 parcelas continuam 84. O mês da simulação é o mês 1; a taxa pré-chaves vale até a entrega e a pós-chaves depois.">
        <Faixa itens={[['Saldo restante da entrada', brl(r.saldo), true, r.saldo < 0]]} />
        <div className="sim__campos">
          <Campo rotulo="Quantidade de parcelas">
            <select value={s.prazo} onChange={(e) => setS((x) => ({ ...x, prazo: e.target.value === 'outro' ? 'outro' : Number(e.target.value) }))}>
              {[...new Set([...config.prazos, ...(s.prazo !== 'outro' ? [Number(s.prazo)] : [])])].sort((a, b) => a - b).map((p) => <option key={p} value={p}>{p}x</option>)}
              {(config.permitirPrazoPersonalizado || s.prazo === 'outro') && <option value="outro">Personalizado…</option>}
            </select>
          </Campo>
          {s.prazo === 'outro' && (
            <Campo rotulo="Parcelas (personalizado)"><input inputMode="numeric" value={s.prazoPersonalizado} onChange={muda('prazoPersonalizado')} /></Campo>
          )}
          <Campo rotulo="Data da 1ª parcela"><input type="date" value={s.primeiroVencimento} onChange={muda('primeiroVencimento')} /></Campo>
          <Campo rotulo="Correção pré-chaves (% a.m.)"><input inputMode="decimal" value={s.taxaPre} onChange={muda('taxaPre')} /></Campo>
          <Campo rotulo="Correção pós-chaves (% a.m.)"><input inputMode="decimal" value={s.taxaPos} onChange={muda('taxaPos')} /></Campo>
          <Campo rotulo="Entrega do empreendimento">
            {mesesCalc != null ? (
              <input value={`${entregaTexto} · ${s.mesesAteEntrega} meses`} readOnly className="sim__somente-leitura" />
            ) : (
              <input inputMode="numeric" value={s.mesesAteEntrega} onChange={muda('mesesAteEntrega')} placeholder="meses até a entrega" />
            )}
            {mesesCalc == null && <small>sem data: informe em quantos meses</small>}
          </Campo>
        </div>
        {sugestaoPrimeira && (
          <p className="sim__aviso">
            A 1ª parcela precisa vencer depois do último sinal ({dataBR(ultimoSinal)}).{' '}
            <button type="button" className="sim__link" onClick={() => setS((x) => ({ ...x, primeiroVencimento: sugestaoPrimeira }))}>Usar {dataBR(sugestaoPrimeira)}</button>
          </p>
        )}
        {r.ok && (
          <ul className="sim__fatos">
            <li>Sinais: {dataBR(r.datas.primeiroSinal)} a {dataBR(r.datas.ultimoSinal)} ({r.sinais.length} {r.sinais.length === 1 ? 'sinal' : 'sinais'} em {r.datas.competenciasSinais.length} {r.datas.competenciasSinais.length === 1 ? 'competência' : 'competências'})</li>
            {r.anuais.length > 0 && <li>Anuais: {r.anuais.map((a) => dataBR(a.data)).join(', ')}</li>}
            <li>Parcelas: {dataBR(r.datas.primeiraParcela)} a {dataBR(r.datas.ultimaParcela)} · mensais</li>
            <li>{r.linear.parcelasPre} parcelas pré-chaves · {r.linear.parcelasPos} pós-chaves</li>
            <li>1ª parcela no mês {r.datas.mesDaPrimeiraParcela} da simulação · correção pós-chaves a partir de {mesAno(r.datas.inicioPosChaves)}</li>
          </ul>
        )}
      </Bloco>
    ),
  };
  const ordem = config.ordemSecoes;
  const nFluxos = ordem.length + 1;

  return (
    <div className="sim">
      <header className="sim__topo">
        <div className="container sim__topo-in">
          <button type="button" className="btn-icone" onClick={voltar} aria-label="Voltar"><Icon name="arrowLeft" /></button>
          <Logo compacto />
          <div className="sim__titulo">
            <strong>Simulador Audaz</strong>
            <span>Montagem de proposta · fluxo corrigido</span>
          </div>
          {(!plano || plano.token) && (
            <button type="button" className="visor__botao visor__botao--claro" onClick={() => setCompartilhando({ atualizado: Boolean(origem) && alterado })} disabled={!ok} title={ok ? undefined : 'Complete a simulação para compartilhar'}>
              <Icon name="share" size={17} /> <span className="sim__rotulo">{origem && alterado ? 'Compartilhar plano atualizado' : 'Compartilhar plano'}</span>
            </button>
          )}
          <button type="button" className="visor__botao visor__botao--claro" onClick={nova}><Icon name="refresh" size={17} /> <span className="sim__rotulo">Nova</span></button>
          <button type="button" className="visor__botao" onClick={() => window.print()} disabled={!ok || faltam.length > 0} title={faltam.length ? `Falta: ${faltam.join(', ')}` : undefined}><Icon name="download" size={17} /> <span className="sim__rotulo">Gerar PDF</span></button>
        </div>
        <nav className="container sim__passos" aria-label="Seções do simulador">
          {ordem.map((k, i) => <a key={k} href={`#secao-${k}`}><b>{i + 1}</b> {SECOES[k]}</a>)}
          <a href="#sim-resultado"><b>{nFluxos}</b> Fluxos</a>
          <a href="#sim-resumo"><b>{nFluxos + 1}</b> Resumo</a>
          <a href="#sim-risco"><b><Icon name="alert" size={12} /></b> Risco</a>
        </nav>
      </header>

      <main className="container sim__corpo">
        <p className="sim__validacao">
          <Icon name="alert" size={16} /> <span><b>Em validação.</b> Os valores conferem com o simulador de referência nos cenários homologados, mas a regra ainda precisa ser confirmada com mais simulações reais. Confira a memória de cálculo.</span>
        </p>
        {plano && (
          <BarraPlano
            plano={plano} token={token} editando={editando} alterado={alterado}
            onEditar={() => setEditando(true)}
            onDescartar={() => { setS(plano.inicial); setEditando(false); }}
          />
        )}
        {(!plano || plano.token) && <>
        {faltam.length > 0 && (
          <p className="sim__pendentes"><Icon name="info" size={16} /> <span><b>Campos obrigatórios:</b> {faltam.join(' · ')}</span></p>
        )}

        <fieldset className="sim__trava" disabled={!editando}>
        <div className="sim__grade">
          <div className="sim__form">
            {ordem.map((k, i) => secoes[k](i + 1))}
          </div>

          <aside id="sim-resultado" className="sim__resultado" aria-live="polite">
            {!ok ? (
              <div className="sim__card sim__pendencias">
                <h3>Para calcular, falta:</h3>
                <ul>{[...r.problemas, ...bloqueios].map((p) => <li key={p}>{p}</li>)}</ul>
              </div>
            ) : (
              <>
                {config.mostrarLinear && (
                  <div className="sim__card sim__destaque">
                    <span>{nFluxos} · Fluxo linear</span>
                    <strong>{r.quantidadeParcelas}× {brl(r.linear.parcela)}</strong>
                    <small>a partir de {dataBR(r.datas.primeiraParcela)}</small>
                    <dl>
                      <div><dt>Saldo da entrada</dt><dd>{brl(r.saldo)}</dd></div>
                      <div><dt>Sem correção (referência)</dt><dd>{brl(r.linear.semCorrecao)}</dd></div>
                      <div><dt>Total do fluxo</dt><dd>{brl(r.linear.total)}</dd></div>
                      <div><dt>Correção aplicada</dt><dd>{brl(r.linear.correcao)}</dd></div>
                    </dl>
                    {Math.abs(r.linear.diferencaArredondamento) > 0 && (
                      <p className="sim__nota">Arredondar a parcela em centavos muda o valor presente em {brl(r.linear.diferencaArredondamento)}.</p>
                    )}
                  </div>
                )}

                {!comEscalonado ? (
                  <button type="button" className="sim__card sim__mostrar-esc" onClick={alternarEscalonado}>
                    <Icon name="eye" size={16} /> Mostrar plano escalonado
                  </button>
                ) : (
                <div className={`sim__card${config.mostrarLinear ? '' : ' sim__escalonado-destaque'}`}>
                  <h3 className="sim__esc-titulo">
                    <span>{config.mostrarLinear ? '' : `${nFluxos} · `}Fluxo escalonado</span>
                    {config.mostrarLinear && <button type="button" className="sim__link" onClick={alternarEscalonado}><Icon name="eyeOff" size={14} /> Ocultar</button>}
                  </h3>
                  <div className="sim__campos">
                    <Campo rotulo="Faixas"><select value={s.faixas} onChange={muda('faixas')}>{[...new Set([...config.faixas, Number(s.faixas)])].sort((a, b) => a - b).map((f) => <option key={f}>{f}</option>)}</select></Campo>
                  </div>
                  <ul className="sim__faixas">
                    {r.escalonado.grupos.map((g) => (
                      <li key={g.de}><span>Parcelas {g.de}–{g.ate}</span><b>{brl(g.valor)}</b></li>
                    ))}
                  </ul>
                  <p className="sim__nota">O saldo é dividido entre as faixas em pesos decrescentes ({pesosTexto(r.escalonado.grupos.length)}, em valor presente). Total {brl(r.escalonado.total)}.</p>
                </div>
                )}

                <RiscoResumo
                  a={analise}
                  rotuloRanking={configRisco.politicas[s.ranking]?.rotulo}
                  comEscalonado={comEscalonado}
                  sugestao={sugestaoSinal}
                  rotuloAto={rotuloSinal(config, 0)}
                  onUsarSinal={usarSinal}
                  onDetalhes={() => { setVerRisco(true); setTimeout(() => document.getElementById('risco-titulo')?.scrollIntoView({ behavior: 'smooth' }), 50); }}
                />

                <Resumo n={nFluxos + 1} s={s} r={r} lido={lido} config={config} configRisco={configRisco} comEscalonado={comEscalonado} />
              </>
            )}

            <div className="sim__card sim__salvar">
              <Campo rotulo="Nome da simulação"><input value={s.nome} onChange={muda('nome')} placeholder="ex.: Maria · BL-03 401" /></Campo>
              <div className="sim__acoes">
                <button type="button" className="btn btn--primary" onClick={() => salvar(false)}>{idAtual ? 'Salvar alterações' : 'Salvar'}</button>
                {idAtual && <button type="button" className="btn btn--ghost" onClick={() => salvar(true)}>Duplicar</button>}
              </div>
              {aviso && <p className="sim__nota">{aviso}</p>}
            </div>
          </aside>
        </div>

        <section className="sim__card sim__memoria">
          <button type="button" className="sim__memoria-botao" onClick={() => setVerRisco((v) => !v)} aria-expanded={verRisco}>
            <Icon name="alert" size={18} /> Análise de risco completa {verRisco ? '▲' : '▼'}
          </button>
        </section>
        {verRisco && <AnaliseRisco
          r={r}
          cliente={{ ranking: s.ranking, renda: lido.renda, parcelaFinanciamento: lido.parcelaFinanciamento }}
          risco={{ outrasParcelas: '', referencia: {}, ...s.risco }}
          onRisco={(risco) => setS((x) => ({ ...x, risco }))}
          config={configRisco}
          lerNumero={lerNumero}
          anuais={{ ...lido.anuais, limiteRenda: config.anuais.limiteRenda }}
          escalonado={comEscalonado}
        />}
        </fieldset>

        {ok && (
          <section className="sim__card sim__memoria">
            <button type="button" className="sim__memoria-botao" onClick={() => setVerMemoria((v) => !v)} aria-expanded={verMemoria}>
              <Icon name="list" size={18} /> Memória de cálculo ({r.cronograma.length} parcelas) {verMemoria ? '▲' : '▼'}
            </button>
            {verMemoria && <MemoriaCalculo r={r} />}
          </section>
        )}

        {salvas.length > 0 && (
          <section className="sim__card sim__salvas">
            <h3>Simulações salvas neste navegador</h3>
            <ul>
              {salvas.map((x) => (
                <li key={x.id} className={x.id === idAtual ? 'atual' : ''}>
                  <label><input type="checkbox" checked={comparar.includes(x.id)} onChange={() => alternarComparar(x.id)} /> Comparar</label>
                  <span className="sim__salvas-nome">{x.nome}<small>{new Date(x.salvoEm).toLocaleString('pt-BR')}</small></span>
                  <button type="button" className="btn btn--ghost" onClick={() => abrir(x)}>Abrir</button>
                  <button type="button" className="sim__remover" aria-label={`Excluir ${x.nome}`} onClick={() => excluir(x.id)}><Icon name="close" size={16} /></button>
                </li>
              ))}
            </ul>
            {comparar.length >= 2 && <Comparacao registros={salvas.filter((x) => comparar.includes(x.id))} config={config} />}
          </section>
        )}

        </>}

        <p className="sim__rodape">Simulação estimada, sujeita a análise de crédito e às condições vigentes no fechamento. <Link to="/simulador">Voltar ao simulador anterior</Link></p>
      </main>

      {/* Celular: o resultado fica no fim da página; esta barra mostra a parcela enquanto se preenche. */}
      <button type="button" className="sim__barra" onClick={() => document.getElementById('sim-resultado')?.scrollIntoView({ behavior: 'smooth' })}>
        {ok ? (
          config.mostrarLinear
            ? <><span>{r.quantidadeParcelas}× <b>{brl(r.linear.parcela)}</b></span><small>Saldo {brl(r.saldo)} · ver resultado ↓</small></>
            : <><span>Escalonado: <b>{brl(r.escalonado.grupos[0]?.valor)}</b></span><small>Saldo {brl(r.saldo)} · ver resultado ↓</small></>
        ) : <><span>Faltam dados</span><small>{[...r.problemas, ...bloqueios][0]}</small></>}
      </button>

      {ok && <Impressao s={s} r={r} lido={lido} config={config} comEscalonado={comEscalonado} />}

      {compartilhando && (
        <CompartilharPlano atualizado={compartilhando.atualizado} gerar={gerarLink} textoCom={textoDoPlano} onFechar={fecharCompartilhar} />
      )}

      {escolhendo && (
        <EscolherUnidade
          emp={escolhendo}
          entregaEmp={entregaDe(escolhendo)?.texto}
          onEscolher={escolherUnidade}
          onFechar={() => setEscolhendo(null)}
        />
      )}
    </div>
  );
}

/** Faixa do plano aberto por link: versão, versões anteriores e EDITAR PLANO. */
function BarraPlano({ plano, token, editando, alterado, onEditar, onDescartar }) {
  if (plano.carregando) return <p className="sim__plano">Abrindo o plano…</p>;
  if (plano.erro) {
    return (
      <div className="sim__plano sim__plano--erro" role="alert">
        <p><Icon name="alert" size={16} /> {plano.erro}</p>
        <Link className="btn btn--ghost" to="/simulador/audaz">Nova simulação</Link>
      </div>
    );
  }
  const versoes = [...(plano.versoes || [])].sort((a, b) => a.versao - b.versao);
  const recente = versoes.find((v) => v.token === plano.mais_recente);
  const quando = plano.criado_em ? new Date(plano.criado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '';
  return (
    <div className="sim__plano">
      <div className="sim__plano-info">
        <strong><Icon name="share" size={15} /> Plano compartilhado · versão {plano.versao}</strong>
        <span>{quando && `criada em ${quando}`}{plano.mais_recente === token ? ' · versão mais recente' : ''}</span>
        {plano.mais_recente !== token && recente && (
          <Link className="sim__link" to={`/plano/${recente.token}`}>Existe uma versão mais nova (versão {recente.versao}) — abrir</Link>
        )}
        {versoes.length > 1 && (
          <nav className="sim__plano-versoes" aria-label="Versões do plano">
            {versoes.map((v) => (v.token === token
              ? <b key={v.token} aria-current="page">v{v.versao}</b>
              : <Link key={v.token} to={`/plano/${v.token}`}>v{v.versao}</Link>))}
          </nav>
        )}
      </div>
      {editando ? (
        <div className="sim__plano-acoes">
          <span>{alterado ? 'Alterações ainda não compartilhadas: use Compartilhar plano atualizado.' : 'Editando. As contas são refeitas a cada alteração.'}</span>
          <button type="button" className="btn btn--ghost" onClick={onDescartar}>Descartar alterações</button>
        </div>
      ) : (
        <button type="button" className="btn btn--primary" onClick={onEditar}><Icon name="sliders" size={16} /> EDITAR PLANO</button>
      )}
    </div>
  );
}

const obrig = (config, campo, rotulo) => (config.camposObrigatorios[campo] ? `${rotulo} *` : rotulo);

function Bloco({ id, n, titulo, ajuda, children }) {
  return (
    <section id={id} className="sim__card sim__bloco">
      <h2><span className="sim__num">{n}</span> {titulo}</h2>
      {ajuda && <p className="sim__ajuda">{ajuda}</p>}
      {children}
    </section>
  );
}
function Campo({ rotulo, children }) {
  return <label className="campo"><span>{rotulo}</span>{children}</label>;
}
/** Valores em destaque ao fim de uma seção: [rótulo, valor, forte?, negativo?]. */
function Faixa({ itens }) {
  return (
    <div className="sim-faixa">
      {itens.map(([rot, val, forte, neg]) => (
        <div key={rot} className={forte ? 'forte' : ''}><span>{rot}</span><strong className={neg ? 'neg' : ''}>{val}</strong></div>
      ))}
    </div>
  );
}
const formatarBR = (valor) => lerNumero(valor).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function Dinheiro({ rotulo, valor, onChange, destaque }) {
  return (
    <label className={`campo sim__dinheiro${destaque ? ' sim__dinheiro--destaque' : ''}`}>
      <span>{rotulo}</span>
      <div>
        <i>R$</i>
        <input
          inputMode="decimal" placeholder="0,00" value={valor} onChange={onChange}
          // Ao sair do campo, mostra no formato brasileiro (170000 → 170.000,00).
          onBlur={() => {
            if (!String(valor).trim()) return;
            const f = formatarBR(valor);
            if (f !== valor) onChange({ target: { value: f } });
          }}
        />
      </div>
    </label>
  );
}
function DinheiroCurto({ valor, onChange, disabled, rotulo }) {
  return (
    <span className="sim__dinheiro sim-desc__rs">
      <div>
        <i>R$</i>
        <input
          inputMode="decimal" placeholder="0,00" value={valor} disabled={disabled} aria-label={`${rotulo} (R$)`}
          onChange={(e) => onChange(e.target.value)}
          onBlur={() => { if (String(valor).trim() && formatarBR(valor) !== valor) onChange(formatarBR(valor)); }}
        />
      </div>
    </span>
  );
}

function Resumo({ n, s, r, lido, config, configRisco, comEscalonado }) {
  const linhas = [
    ['Cliente', s.cliente || '—'],
    ['Ranking', s.ranking ? configRisco.politicas[s.ranking]?.rotulo : '—'],
    ['Empreendimento', s.empreendimento || '—'],
    ['Unidade', [s.unidade, s.bloco && `bloco ${s.bloco}`].filter(Boolean).join(' · ') || '—'],
    ['Data de entrega', s.entregaData ? textoEntrega(s.entregaData) : '—'],
    null,
    ['Valor original', brl(lido.valorOriginal)],
    ['Total de descontos', `− ${brl(lido.descontos.total)}`],
    ['Valor final da unidade', brl(lido.descontos.valorFinal), 'forte'],
    ['Financiamento', `− ${brl(lido.recursos.financiamento)}`],
    ['Subsídios', `− ${brl(lido.recursos.subsidios)}`],
    ['FGTS', `− ${brl(lido.recursos.fgts)}`],
    ...(lido.recursos.outros ? [['Outros recursos', `− ${brl(lido.recursos.outros)}`]] : []),
    ['Entrada total', brl(r.composicao.entrada), 'forte'],
    ['Total de sinais', brl(r.totalSinais)],
    ['Total de anuais', brl(r.totalAnuais)],
    ['Saldo restante da entrada', brl(r.saldo), 'forte'],
    null,
    ['Prazo', `${r.quantidadeParcelas} parcelas`],
    ['Primeira parcela', dataBR(r.datas.primeiraParcela)],
    ...(config.mostrarLinear ? [['Fluxo linear', `${r.quantidadeParcelas}× ${brl(r.linear.parcela)}`]] : []),
    ...(comEscalonado ? [['Fluxo escalonado', r.escalonado.grupos.map((g) => `${g.de}–${g.ate}: ${brl(g.valor)}`).join(' · ')]] : []),
  ];
  return (
    <div id="sim-resumo" className="sim__card">
      <h3>{n} · Resumo da proposta</h3>
      <dl className="sim__resumo">
        {linhas.map((l, i) => (l ? <div key={l[0]} className={l[2] || ''}><dt>{l[0]}</dt><dd>{l[1]}</dd></div> : <hr key={`hr${i}`} />))}
      </dl>
    </div>
  );
}

function MemoriaCalculo({ r }) {
  return (
    <div className="sim__tabela">
      <table>
        <thead>
          <tr><th>Nº</th><th>Vencimento</th><th>Competência</th><th>Fase</th><th>Taxa do mês</th><th>Fator acumulado</th><th>Parcela</th><th>Valor presente</th></tr>
        </thead>
        <tbody>
          {r.cronograma.map((c) => (
            <tr key={c.numero} className={c.fase === 'pré-chaves' ? 'pre' : ''}>
              <td>{c.numero}</td><td>{dataBR(c.data)}</td><td>mês {c.competencia}</td><td>{c.fase}</td>
              <td>{pct(c.taxa)}</td><td>{c.fator.toFixed(6)}</td><td>{brl(c.parcela)}</td><td>{brl(c.valorPresente)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Comparacao({ registros, config }) {
  const linhas = registros.map((x) => {
    const dados = { ...simulacaoNova(config), ...migrarSimulacao(x.dados) };
    return { nome: x.nome, r: simular(lerProposta(dados, config).motor), esc: !config.mostrarLinear || Boolean(dados.verEscalonado) };
  });
  const itens = [
    ['Valor original', (r) => brl(r.composicao.valorImovel)],
    ['Entrada', (r) => brl(r.composicao.entrada)],
    ['Sinais', (r) => brl(r.totalSinais)],
    ['Anuais', (r) => brl(r.totalAnuais)],
    ['Saldo da entrada', (r) => brl(r.saldo)],
    ...(config.mostrarLinear ? [['Parcelas', (r) => (r.ok ? `${r.quantidadeParcelas}× ${brl(r.linear.parcela)}` : '—')]] : []),
    ...(linhas.some((l) => l.esc) ? [['Escalonado', (r, l) => (r.ok && l.esc ? r.escalonado.grupos.map((g) => brl(g.valor)).join(' → ') : '—')]] : []),
  ];
  return (
    <div className="sim__tabela sim__comparacao">
      <table>
        <thead><tr><th />{linhas.map((l) => <th key={l.nome}>{l.nome}</th>)}</tr></thead>
        <tbody>{itens.map(([rot, f]) => <tr key={rot}><td>{rot}</td>{linhas.map((l) => <td key={l.nome}>{f(l.r, l)}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

// Versão para o PDF (Gerar PDF → imprimir/salvar): só aparece na impressão.
function Impressao({ s, r, lido, config, comEscalonado }) {
  return (
    <div className="sim-pdf">
      <header>
        <div>
          {/* Enquanto a regra não for homologada, o PDF não pode parecer definitivo. */}
          <small>Proposta · Crédito Associativo · Prévia (cálculo em validação)</small>
          <h1>{s.empreendimento || 'Simulação'}</h1>
          <p>{[s.cliente && `Cliente: ${s.cliente}`, s.unidade && `Unidade: ${s.unidade}`, s.tipologia, s.area && `${s.area} m²`, s.entregaData && `Entrega ${textoEntrega(s.entregaData)}`].filter(Boolean).join(' · ')}</p>
        </div>
        <b>AUDAZ<span>SQUAD</span></b>
      </header>
      <section className="sim-pdf__cards">
        <div><span>Valor final da unidade</span><b>{brl(lido.descontos.valorFinal)}</b></div>
        <div><span>Entrada</span><b>{brl(r.composicao.entrada)}</b></div>
        {config.mostrarLinear
          ? <div className="destaque"><span>Parcelas</span><b>{r.quantidadeParcelas}× {brl(r.linear.parcela)}</b></div>
          : <div className="destaque"><span>Parcelas (escalonado)</span><b>{r.quantidadeParcelas}x a partir de {brl(r.escalonado.grupos[0]?.valor)}</b></div>}
      </section>
      <h2>Valor da unidade</h2>
      <table><tbody>
        <tr><td>Valor original</td><td>{brl(lido.valorOriginal)}</td></tr>
        {lido.descontos.linhas.filter((l) => l.valor).map((l) => <tr key={l.id}><td>{l.rotulo}{l.descricao ? ` · ${l.descricao}` : ''}</td><td>− {brl(l.valor)}</td></tr>)}
        <tr className="forte"><td>Valor final da unidade</td><td>{brl(lido.descontos.valorFinal)}</td></tr>
      </tbody></table>
      <h2>Composição</h2>
      <table><tbody>
        {lido.recursos.linhas.filter((l) => l.valor).map((l) => <tr key={l.id}><td>{l.rotulo}</td><td>− {brl(l.valor)}</td></tr>)}
        <tr className="forte"><td>Entrada</td><td>{brl(r.composicao.entrada)}</td></tr>
      </tbody></table>
      <h2>Como fica a entrada</h2>
      <table><tbody>
        {r.sinais.map((x) => <tr key={x.rotulo}><td>{x.rotulo} · {dataBR(x.data)}</td><td>{brl(x.valor)}</td></tr>)}
        {r.anuais.map((x) => <tr key={x.data}><td>Anual · {dataBR(x.data)}</td><td>{brl(x.valor)}</td></tr>)}
        {config.mostrarLinear && <tr className="forte"><td>Mensais · {r.quantidadeParcelas}× a partir de {dataBR(r.datas.primeiraParcela)}</td><td>{brl(r.linear.parcela)}</td></tr>}
        {config.mostrarLinear && <tr><td>Total em mensais</td><td>{brl(r.linear.total)}</td></tr>}
      </tbody></table>
      {comEscalonado && <>
        <h2>Fluxo escalonado</h2>
        <table><tbody>
          {r.escalonado.grupos.map((g) => <tr key={g.de}><td>Parcelas {g.de} a {g.ate}</td><td>{brl(g.valor)}</td></tr>)}
        </tbody></table>
      </>}
      <p className="sim-pdf__nota">Mensais corrigidas: {pct(r.taxas.pre)} a.m. até a entrega ({r.linear.parcelasPre} parcelas) e {pct(r.taxas.pos)} a.m. depois ({r.linear.parcelasPos} parcelas). Simulação estimada, sujeita a análise de crédito e às condições vigentes no fechamento.</p>
    </div>
  );
}
