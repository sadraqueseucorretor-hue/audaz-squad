import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import Logo from '../components/Logo.jsx';
import BuscaEmpreendimento from '../components/BuscaEmpreendimento.jsx';
import EscolherUnidade from '../components/EscolherUnidade.jsx';
import AnaliseRisco from '../components/AnaliseRisco.jsx';
import { listarEmpreendimentosBV } from '../services/api.js';
import {
  acharPorNome, empreendimentosVisiveis, entregaDoEmpreendimento, mesesAteEntrega, textoEntrega,
} from '../utils/disponibilidade.js';
import { useDados } from '../context/DadosContext.jsx';
import { tituloDaAba } from '../utils/tituloAba.js';
import { simular, somarMeses } from '../utils/motorFinanceiro.js';
import { politicasDoSite } from '../utils/analiseRisco.js';
import '../styles/simulador-audaz.css';

// Simulador próprio do Audaz: a tela só coleta os dados e exibe; todas as contas ficam no
// motor financeiro (utils/motorFinanceiro.js). As simulações salvas ficam neste navegador.

const PRAZOS = [12, 24, 36, 48, 60, 72, 84, 96, 120, 150];
const CHAVE_SALVAS = 'audaz-simulacoes-v1';

const brl = (v) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const pct = (v, casas = 2) => `${((Number(v) || 0) * 100).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas })}%`;
const dataBR = (iso) => (iso ? iso.split('-').reverse().join('/') : '—');
/** "274.700,00" / "274700" / "274700.5" → número. */
export function lerNumero(texto) {
  const t = String(texto ?? '').trim().replace(/[R$\s%]/g, '');
  if (!t) return 0;
  const normal = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t;
  const n = Number(normal);
  return Number.isFinite(n) ? n : 0;
}
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const mesAno = (iso) => (iso ? `${MESES[Number(iso.slice(5, 7)) - 1]}/${iso.slice(0, 4)}` : '—');
/** 4 faixas → "40% · 30% · 20% · 10%" */
const pesosTexto = (f) => Array.from({ length: f }, (_, k) => `${Math.round(((f - k) * 1000) / (f * (f + 1) / 2)) / 10}%`.replace('.', ',')).join(' · ');
const hojeISO = () => new Date().toLocaleDateString('sv-SE'); // AAAA-MM-DD no fuso local

function simulacaoNova() {
  const hoje = hojeISO();
  const dia15 = `${hoje.slice(0, 8)}15`;
  return {
    nome: '', cliente: '', empreendimento: '', unidade: '',
    // Escolha pela disponibilidade (Bora Vender): ids e a data de entrega usada para os meses até a entrega.
    empreendimentoId: '', unidadeId: '', entregaData: '',
    valorImovel: '', descontoComercial: '', descontoPromocional: '', subsidio: '', fgts: '',
    recursosProprios: '', financiamento: '', outros: [],
    sinais: [{ valor: '', data: hoje }],
    prazo: 84, prazoPersonalizado: '',
    dataSimulacao: hoje, primeiroVencimento: somarMeses(dia15, 1), mesesAteEntrega: '',
    taxaPre: '0,5', taxaPos: '1,5', faixas: 4,
    // Dados do cliente para a análise de risco (o motor financeiro não usa).
    risco: { ranking: '', renda: '', parcelaFinanciamento: '', outrasParcelas: '', referencia: {} },
  };
}

// Converte o formulário para a entrada do motor.
function paraMotor(s) {
  const abatimentos = [
    { rotulo: 'Desconto comercial', valor: lerNumero(s.descontoComercial), desconto: true },
    { rotulo: 'Desconto promocional', valor: lerNumero(s.descontoPromocional), desconto: true },
    { rotulo: 'Subsídio habitacional', valor: lerNumero(s.subsidio) },
    { rotulo: 'FGTS', valor: lerNumero(s.fgts) },
    { rotulo: 'Recursos próprios adicionais', valor: lerNumero(s.recursosProprios) },
    { rotulo: 'Financiamento bancário', valor: lerNumero(s.financiamento) },
    ...s.outros.map((o) => ({ rotulo: o.rotulo || 'Outro abatimento', valor: lerNumero(o.valor) })),
  ];
  return {
    valorImovel: lerNumero(s.valorImovel),
    abatimentos,
    sinais: s.sinais.map((x, i) => ({ rotulo: i === 0 ? 'Sinal no ato' : `Sinal ${i}`, valor: lerNumero(x.valor), data: x.data })),
    quantidadeParcelas: s.prazo === 'outro' ? lerNumero(s.prazoPersonalizado) : s.prazo,
    primeiroVencimento: s.primeiroVencimento,
    dataSimulacao: s.dataSimulacao,
    mesesAteEntrega: s.mesesAteEntrega,
    taxas: { pre: lerNumero(s.taxaPre) / 100, pos: lerNumero(s.taxaPos) / 100 },
    faixasEscalonado: Number(s.faixas) || 1,
  };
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
  const [params] = useSearchParams();
  const nomeVindo = params.get('emp') || '';
  const [s, setS] = useState(simulacaoNova);
  // Empreendimentos do Bora Vender (os que o admin deixou aparecer na Disponibilidade).
  const [listaBV, setListaBV] = useState(null);
  const [erroBV, setErroBV] = useState(false);
  const [escolhendo, setEscolhendo] = useState(null); // empreendimento com a janela de unidades aberta
  const [idAtual, setIdAtual] = useState(null);
  const [salvas, setSalvas] = useState(lerSalvas);
  const [comparar, setComparar] = useState([]);
  const [verMemoria, setVerMemoria] = useState(false);
  const [aviso, setAviso] = useState('');

  useEffect(() => {
    document.title = tituloDaAba(site, 'Simulador Audaz');
  }, [site]);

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
      entregaData: entregaDe(emp)?.texto || '',
    }));
    setEscolhendo(emp);
  }
  function escolherUnidade(u) {
    setS((x) => ({
      ...x,
      unidadeId: String(u.id),
      unidade: u.identificador,
      valorImovel: typeof u.valor_final_kit === 'number'
        ? u.valor_final_kit.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        : x.valorImovel,
      entregaData: u.entrega || x.entregaData,
    }));
    setEscolhendo(null);
    setAviso(typeof u.valor_final_kit === 'number' ? '' : 'Essa unidade não tem valor final no Bora Vender: confira o valor do imóvel.');
  }
  const empEscolhido = empreendimentos.find((e) => String(e.id) === s.empreendimentoId);

  const r = useMemo(() => simular(paraMotor(s)), [s]);
  const configRisco = useMemo(() => politicasDoSite(site), [site]);
  const muda = (campo) => (e) => setS((x) => ({ ...x, [campo]: e.target.value }));
  const mudaLista = (lista, i, campo, valor) =>
    setS((x) => ({ ...x, [lista]: x[lista].map((it, k) => (k === i ? { ...it, [campo]: valor } : it)) }));

  function adicionarSinal() {
    setS((x) => {
      const ultimo = x.sinais[x.sinais.length - 1]?.data;
      return { ...x, sinais: [...x.sinais, { valor: '', data: ultimo ? somarMeses(ultimo, 1) : hojeISO() }] };
    });
  }
  const removerSinal = (i) => setS((x) => ({ ...x, sinais: x.sinais.filter((_, k) => k !== i) }));

  function salvar(comoCopia = false) {
    const nome = s.nome.trim() || [s.cliente, s.unidade].filter(Boolean).join(' · ') || 'Simulação sem nome';
    const id = !comoCopia && idAtual ? idAtual : String(Date.now());
    const registro = { id, nome: comoCopia && idAtual ? `${nome} (cópia)` : nome, salvoEm: new Date().toISOString(), dados: { ...s, nome: comoCopia && idAtual ? `${nome} (cópia)` : nome } };
    const lista = [registro, ...salvas.filter((x) => x.id !== id)];
    if (!gravarSalvas(lista)) return setAviso('Não foi possível salvar neste navegador.');
    setSalvas(lista);
    setIdAtual(id);
    setS(registro.dados);
    setAviso(comoCopia ? 'Cópia salva.' : 'Simulação salva neste navegador.');
  }
  function abrir(reg) {
    setS({ ...simulacaoNova(), ...reg.dados });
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
  function nova() {
    setS(simulacaoNova());
    setIdAtual(null);
    setAviso('');
  }
  const alternarComparar = (id) =>
    setComparar((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id].slice(-3)));

  const voltar = () => (window.history.state?.idx > 0 ? navigate(-1) : navigate('/'));

  return (
    <div className="sim">
      <header className="sim__topo">
        <div className="container sim__topo-in">
          <button type="button" className="btn-icone" onClick={voltar} aria-label="Voltar"><Icon name="arrowLeft" /></button>
          <Logo compacto />
          <div className="sim__titulo">
            <strong>Simulador Audaz</strong>
            <span>Crédito Associativo · fluxo corrigido</span>
          </div>
          <button type="button" className="visor__botao visor__botao--claro" onClick={nova}><Icon name="refresh" size={17} /> <span className="sim__rotulo">Nova</span></button>
          <button type="button" className="visor__botao" onClick={() => window.print()} disabled={!r.ok}><Icon name="download" size={17} /> <span className="sim__rotulo">Gerar PDF</span></button>
        </div>
      </header>

      <main className="container sim__corpo">
        <p className="sim__validacao">
          <Icon name="alert" size={16} /> <span><b>Em validação.</b> Os valores conferem com o simulador de referência em 2 casos (R$ 788,57 e o cenário de 4 sinais), mas a regra ainda precisa ser homologada com mais simulações reais. Confira a memória de cálculo.</span>
        </p>

        <div className="sim__grade">
          <div className="sim__form">
            <Bloco n={1} titulo="Dados do imóvel" ajuda="Escolha o empreendimento: abre a disponibilidade para escolher a unidade, que traz o valor final e a entrega.">
              <div className="sim__campos sim__campos--imovel">
                <Campo rotulo="Cliente"><input value={s.cliente} onChange={muda('cliente')} /></Campo>
                {listaBV && !erroBV ? (
                  <BuscaEmpreendimento
                    id="sim-emp"
                    empreendimentos={empreendimentos}
                    selecionado={s.empreendimentoId}
                    onEscolher={escolherEmpreendimento}
                    textoInicial={s.empreendimento}
                    entregaDe={entregaDe}
                  />
                ) : (
                  <Campo rotulo="Empreendimento">
                    <input value={s.empreendimento} onChange={muda('empreendimento')} placeholder={erroBV ? '' : 'Carregando empreendimentos…'} />
                  </Campo>
                )}
                <div className="campo">
                  <label htmlFor="sim-unidade">Unidade</label>
                  <div className="sim__unidade">
                    <input id="sim-unidade" value={s.unidade} onChange={(e) => setS((x) => ({ ...x, unidade: e.target.value, unidadeId: '' }))} placeholder="ex.: BL03-0401" />
                    {empEscolhido && (
                      <button type="button" className="btn btn--ghost" onClick={() => setEscolhendo(empEscolhido)}>
                        <Icon name="grid" size={16} /> {s.unidadeId ? 'Trocar' : 'Escolher'}
                      </button>
                    )}
                  </div>
                </div>
                <Dinheiro rotulo="Valor do imóvel (venda)" valor={s.valorImovel} onChange={muda('valorImovel')} destaque />
              </div>
              {s.entregaData && (
                <p className="sim__entrega">
                  <Icon name="key" size={15} /> Entrega {textoEntrega(s.entregaData)}
                  {s.unidadeId ? ' (da unidade)' : ' (do empreendimento)'}
                  {mesesAteEntrega(s.entregaData, s.dataSimulacao) != null && ` · ${mesesAteEntrega(s.entregaData, s.dataSimulacao)} meses até a entrega, contando o mês atual`}
                </p>
              )}
            </Bloco>

            <Bloco n={2} titulo="Composição financeira" ajuda="Tudo o que abate do valor do imóvel. A entrada é o que sobra.">
              <div className="sim__campos">
                <Dinheiro rotulo="Desconto comercial" valor={s.descontoComercial} onChange={muda('descontoComercial')} />
                <Dinheiro rotulo="Desconto promocional" valor={s.descontoPromocional} onChange={muda('descontoPromocional')} />
                <Dinheiro rotulo="Subsídio habitacional" valor={s.subsidio} onChange={muda('subsidio')} />
                <Dinheiro rotulo="FGTS utilizado" valor={s.fgts} onChange={muda('fgts')} />
                <Dinheiro rotulo="Recursos próprios adicionais" valor={s.recursosProprios} onChange={muda('recursosProprios')} />
                <Dinheiro rotulo="Financiamento bancário" valor={s.financiamento} onChange={muda('financiamento')} />
              </div>
              {s.outros.map((o, i) => (
                <div key={i} className="sim__linha">
                  <Campo rotulo="Outro abatimento"><input value={o.rotulo} onChange={(e) => mudaLista('outros', i, 'rotulo', e.target.value)} placeholder="Descrição" /></Campo>
                  <Dinheiro rotulo="Valor" valor={o.valor} onChange={(e) => mudaLista('outros', i, 'valor', e.target.value)} />
                  <button type="button" className="sim__remover" aria-label="Remover abatimento" onClick={() => setS((x) => ({ ...x, outros: x.outros.filter((_, k) => k !== i) }))}><Icon name="close" size={16} /></button>
                </div>
              ))}
              <button type="button" className="sim__adicionar" onClick={() => setS((x) => ({ ...x, outros: [...x.outros, { rotulo: '', valor: '' }] }))}>+ Outro abatimento</button>
              <div className="sim__total">
                <span>Entrada (valor do imóvel − abatimentos)</span>
                <strong className={r.composicao.entrada < 0 ? 'neg' : ''}>{brl(r.composicao.entrada)}</strong>
              </div>
            </Bloco>

            <Bloco n={3} titulo="Entrada e sinais" ajuda="Os sinais abatem da entrada. O prazo das parcelas não muda com a quantidade de sinais.">
              {s.sinais.map((x, i) => (
                <div key={i} className="sim__linha">
                  <Dinheiro rotulo={i === 0 ? 'Sinal no ato (obrigatório)' : `Sinal ${i}`} valor={x.valor} onChange={(e) => mudaLista('sinais', i, 'valor', e.target.value)} />
                  <Campo rotulo="Vencimento"><input type="date" value={x.data} onChange={(e) => mudaLista('sinais', i, 'data', e.target.value)} /></Campo>
                  {i > 0 ? (
                    <button type="button" className="sim__remover" aria-label={`Remover sinal ${i}`} onClick={() => removerSinal(i)}><Icon name="close" size={16} /></button>
                  ) : <span className="sim__remover sim__remover--vazio" />}
                </div>
              ))}
              <button type="button" className="sim__adicionar" onClick={adicionarSinal}>+ Adicionar sinal</button>
              <div className="sim__total sim__total--duplo">
                <div><span>Total de sinais</span><strong>{brl(r.totalSinais)}</strong></div>
                <div><span>Saldo da entrada (a parcelar)</span><strong className={r.saldo < 0 ? 'neg' : ''}>{brl(r.saldo)}</strong></div>
              </div>
            </Bloco>

            <Bloco n={4} titulo="Cronograma de pagamentos">
              <div className="sim__campos">
                <Campo rotulo="Prazo">
                  <select value={s.prazo} onChange={(e) => setS((x) => ({ ...x, prazo: e.target.value === 'outro' ? 'outro' : Number(e.target.value) }))}>
                    {PRAZOS.map((p) => <option key={p} value={p}>{p}x</option>)}
                    <option value="outro">Personalizado…</option>
                  </select>
                </Campo>
                {s.prazo === 'outro' && (
                  <Campo rotulo="Quantidade de parcelas"><input inputMode="numeric" value={s.prazoPersonalizado} onChange={muda('prazoPersonalizado')} /></Campo>
                )}
                <Campo rotulo="1ª parcela"><input type="date" value={s.primeiroVencimento} onChange={muda('primeiroVencimento')} /></Campo>
                <Campo rotulo="Entrega em (meses)">
                  <input inputMode="numeric" value={s.mesesAteEntrega} onChange={muda('mesesAteEntrega')} placeholder="ex.: 8" />
                  {s.entregaData && mesesAteEntrega(s.entregaData, s.dataSimulacao) != null && <small>pela entrega {textoEntrega(s.entregaData)}</small>}
                </Campo>
              </div>
              {r.ok && (
                <ul className="sim__fatos">
                  <li>Sinais: {dataBR(r.datas.primeiroSinal)} a {dataBR(r.datas.ultimoSinal)} ({r.sinais.length} {r.sinais.length === 1 ? 'sinal' : 'sinais'} em {r.datas.competenciasSinais.length} {r.datas.competenciasSinais.length === 1 ? 'competência' : 'competências'})</li>
                  <li>Parcelas: {dataBR(r.datas.primeiraParcela)} a {dataBR(r.datas.ultimaParcela)} · mensais</li>
                  <li>{r.linear.parcelasPre} parcelas pré-chaves · {r.linear.parcelasPos} pós-chaves</li>
                  <li>1ª parcela no mês {r.datas.mesDaPrimeiraParcela} da simulação · correção pós-chaves a partir de {mesAno(r.datas.inicioPosChaves)}</li>
                </ul>
              )}
            </Bloco>

            <Bloco n={5} titulo="Parâmetros de correção" ajuda="O mês da simulação é o mês 1. A taxa pré-chaves vale enquanto o mês for menor que os meses até a entrega; depois, pós-chaves.">
              <div className="sim__campos">
                <Campo rotulo="Data da simulação"><input type="date" value={s.dataSimulacao} onChange={muda('dataSimulacao')} /></Campo>
                <Campo rotulo="Correção pré-chaves (% a.m.)"><input inputMode="decimal" value={s.taxaPre} onChange={muda('taxaPre')} /></Campo>
                <Campo rotulo="Correção pós-chaves (% a.m.)"><input inputMode="decimal" value={s.taxaPos} onChange={muda('taxaPos')} /></Campo>
              </div>
            </Bloco>
          </div>

          <aside id="sim-resultado" className="sim__resultado" aria-live="polite">
            {!r.ok ? (
              <div className="sim__card sim__pendencias">
                <h3>Para calcular, falta:</h3>
                <ul>{r.problemas.map((p) => <li key={p}>{p}</li>)}</ul>
              </div>
            ) : (
              <>
                <div className="sim__card sim__destaque">
                  <span>6 · Fluxo linear</span>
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

                <div className="sim__card">
                  <h3>7 · Fluxo escalonado</h3>
                  <div className="sim__campos">
                    <Campo rotulo="Faixas"><select value={s.faixas} onChange={muda('faixas')}>{[1, 2, 3, 4, 5, 6].map((f) => <option key={f}>{f}</option>)}</select></Campo>
                  </div>
                  <ul className="sim__faixas">
                    {r.escalonado.grupos.map((g) => (
                      <li key={g.de}><span>Meses {g.de}–{g.ate}</span><b>{brl(g.valor)}</b></li>
                    ))}
                  </ul>
                  <p className="sim__nota">O saldo é dividido entre as faixas em pesos decrescentes ({pesosTexto(r.escalonado.grupos.length)}, em valor presente). Total {brl(r.escalonado.total)}.</p>
                </div>

                <div className="sim__card">
                  <h3>8 · Resumo da operação</h3>
                  <dl className="sim__resumo">
                    <div><dt>Valor do imóvel</dt><dd>{brl(r.composicao.valorImovel)}</dd></div>
                    {r.composicao.itens.map((x) => <div key={x.rotulo}><dt>{x.rotulo}</dt><dd>− {brl(x.valor)}</dd></div>)}
                    <div className="forte"><dt>Entrada total</dt><dd>{brl(r.composicao.entrada)}</dd></div>
                    <div><dt>Total de sinais</dt><dd>{brl(r.totalSinais)}</dd></div>
                    <div><dt>Saldo da entrada</dt><dd>{brl(r.saldo)}</dd></div>
                    <div><dt>Parcelas (linear)</dt><dd>{r.quantidadeParcelas}× {brl(r.linear.parcela)}</dd></div>
                    <div><dt>Total pago em parcelas</dt><dd>{brl(r.linear.total)}</dd></div>
                    <div className="forte"><dt>Pago pelo cliente (sinais + parcelas)</dt><dd>{brl(r.resumo.pagoPeloClienteLinear)}</dd></div>
                    <div className="forte"><dt>Total geral da operação</dt><dd>{brl(r.resumo.totalGeralLinear)}</dd></div>
                  </dl>
                </div>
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

        <AnaliseRisco
          r={r}
          cliente={{ ...simulacaoNova().risco, ...s.risco }}
          onCliente={(risco) => setS((x) => ({ ...x, risco }))}
          config={configRisco}
          lerNumero={lerNumero}
        />

        {r.ok && (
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
            {comparar.length >= 2 && <Comparacao registros={salvas.filter((x) => comparar.includes(x.id))} />}
          </section>
        )}

        <p className="sim__rodape">Simulação estimada, sujeita a análise de crédito e às condições vigentes no fechamento. <Link to="/simulador">Voltar ao simulador anterior</Link></p>
      </main>

      {/* Celular: o resultado fica no fim da página; esta barra mostra a parcela enquanto se preenche. */}
      <button type="button" className="sim__barra" onClick={() => document.getElementById('sim-resultado')?.scrollIntoView({ behavior: 'smooth' })}>
        {r.ok ? <><span>{r.quantidadeParcelas}× <b>{brl(r.linear.parcela)}</b></span><small>Saldo {brl(r.saldo)} · ver resultado ↓</small></>
          : <><span>Faltam dados</span><small>{r.problemas[0]}</small></>}
      </button>

      {r.ok && <Impressao s={s} r={r} />}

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

function Bloco({ n, titulo, ajuda, children }) {
  return (
    <section className="sim__card sim__bloco">
      <h2><span className="sim__num">{n}</span> {titulo}</h2>
      {ajuda && <p className="sim__ajuda">{ajuda}</p>}
      {children}
    </section>
  );
}
function Campo({ rotulo, children }) {
  return <label className="campo"><span>{rotulo}</span>{children}</label>;
}
function Dinheiro({ rotulo, valor, onChange, destaque }) {
  return (
    <label className={`campo sim__dinheiro${destaque ? ' sim__dinheiro--destaque' : ''}`}>
      <span>{rotulo}</span>
      <div>
        <i>R$</i>
        <input
          inputMode="decimal" placeholder="0,00" value={valor} onChange={onChange}
          // Ao sair do campo, mostra no formato brasileiro (170000 → 170.000,00).
          onBlur={(e) => {
            if (!String(valor).trim()) return;
            const formatado = lerNumero(valor).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
            if (formatado !== valor) onChange({ target: { value: formatado } });
          }}
        />
      </div>
    </label>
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
        <tfoot>
          <tr><td colSpan={6}>Soma (deve igualar o saldo da entrada {brl(r.saldo)})</td><td>{brl(r.linear.total)}</td><td>{brl(r.cronograma.reduce((a, c) => a + c.valorPresente, 0))}</td></tr>
        </tfoot>
      </table>
    </div>
  );
}

function Comparacao({ registros }) {
  const linhas = registros.map((x) => ({ nome: x.nome, r: simular(paraMotor({ ...simulacaoNova(), ...x.dados })) }));
  const itens = [
    ['Valor do imóvel', (r) => brl(r.composicao.valorImovel)],
    ['Entrada', (r) => brl(r.composicao.entrada)],
    ['Sinais', (r) => brl(r.totalSinais)],
    ['Saldo da entrada', (r) => brl(r.saldo)],
    ['Parcelas', (r) => (r.ok ? `${r.quantidadeParcelas}× ${brl(r.linear.parcela)}` : '—')],
    ['Escalonado', (r) => (r.ok ? r.escalonado.grupos.map((g) => brl(g.valor)).join(' → ') : '—')],
    ['Total em parcelas', (r) => (r.ok ? brl(r.linear.total) : '—')],
    ['Pago pelo cliente', (r) => (r.ok ? brl(r.resumo.pagoPeloClienteLinear) : '—')],
  ];
  return (
    <div className="sim__tabela sim__comparacao">
      <table>
        <thead><tr><th />{linhas.map((l) => <th key={l.nome}>{l.nome}</th>)}</tr></thead>
        <tbody>{itens.map(([rot, f]) => <tr key={rot}><td>{rot}</td>{linhas.map((l) => <td key={l.nome}>{f(l.r)}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

// Versão para o PDF (Gerar PDF → imprimir/salvar): só aparece na impressão.
function Impressao({ s, r }) {
  return (
    <div className="sim-pdf">
      <header>
        <div>
          {/* Enquanto a regra não for homologada, o PDF não pode parecer definitivo. */}
          <small>Plano de pagamento · Crédito Associativo · Prévia (cálculo em validação)</small>
          <h1>{s.empreendimento || 'Simulação'}</h1>
          <p>{[s.cliente && `Cliente: ${s.cliente}`, s.unidade && `Unidade: ${s.unidade}`, String(s.mesesAteEntrega).trim() && `Entrega em ${s.mesesAteEntrega} meses`].filter(Boolean).join(' · ')}</p>
        </div>
        <b>AUDAZ<span>SQUAD</span></b>
      </header>
      <section className="sim-pdf__cards">
        <div><span>Valor do imóvel</span><b>{brl(r.composicao.valorImovel)}</b></div>
        <div><span>Entrada</span><b>{brl(r.composicao.entrada)}</b></div>
        <div className="destaque"><span>Parcelas</span><b>{r.quantidadeParcelas}× {brl(r.linear.parcela)}</b></div>
      </section>
      <h2>Composição</h2>
      <table><tbody>
        <tr><td>Valor do imóvel</td><td>{brl(r.composicao.valorImovel)}</td></tr>
        {r.composicao.itens.map((x) => <tr key={x.rotulo}><td>{x.rotulo}</td><td>− {brl(x.valor)}</td></tr>)}
        <tr className="forte"><td>Entrada</td><td>{brl(r.composicao.entrada)}</td></tr>
      </tbody></table>
      <h2>Como fica a entrada</h2>
      <table><tbody>
        {r.sinais.map((x) => <tr key={x.rotulo}><td>{x.rotulo} · {dataBR(x.data)}</td><td>{brl(x.valor)}</td></tr>)}
        <tr className="forte"><td>Mensais · {r.quantidadeParcelas}× a partir de {dataBR(r.datas.primeiraParcela)}</td><td>{brl(r.linear.parcela)}</td></tr>
        <tr><td>Total em mensais</td><td>{brl(r.linear.total)}</td></tr>
      </tbody></table>
      <p className="sim-pdf__nota">Mensais corrigidas: {pct(r.taxas.pre)} a.m. até a entrega ({r.linear.parcelasPre} parcelas) e {pct(r.taxas.pos)} a.m. depois ({r.linear.parcelasPos} parcelas). Simulação estimada, sujeita a análise de crédito e às condições vigentes no fechamento.</p>
    </div>
  );
}
