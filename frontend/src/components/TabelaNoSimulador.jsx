import { useEffect, useMemo, useState } from 'react';
import Icon from './Icon.jsx';
import { analisarUrlMaterial } from '../utils/materiais.js';
import { agruparArquivos, listarPastaDrive, temChaveDrive } from '../utils/pastaDrive.js';
import { listarAbasPlanilha, urlAbaPlanilha } from '../utils/planilha.js';
import { tabelaDoEmpreendimento } from '../utils/tabelaDoEmpreendimento.js';
import { fonteDoEmpreendimento } from '../utils/tabelas.js';
import { formatarDataHora } from '../utils/format.js';

// Painel lateral do simulador com a Tabela de valores do Audaz Squad (a mesma da página "Tabela de valores").
// Abre direto na tabela do empreendimento escolhido; o formulário continua à esquerda para copiar os valores.
// Pasta do Drive → PDF do empreendimento; planilha → aba do empreendimento. Dá para trocar de tabela no seletor.
export default function TabelaNoSimulador({ emp, site, onFechar }) {
  const fonte = fonteDoEmpreendimento(emp, site);
  const url = fonte ? site[fonte.campo] : '';
  const analise = url ? analisarUrlMaterial(url) : null;
  const pasta = analise?.valido && analise.drive?.tipo === 'pasta' ? analise.drive : null;
  const planilha = analise?.valido && analise.drive?.tipo === 'planilha' ? analise.drive : null;
  const semChave = pasta && !temChaveDrive();
  const [lista, setLista] = useState({ carregando: Boolean((pasta && !semChave) || planilha), itens: [] });
  const [escolhido, setEscolhido] = useState(null); // escolha manual; sem ela, a do empreendimento
  const [larga, setLarga] = useState(false);

  useEffect(() => {
    let ativo = true;
    if (pasta && !semChave) {
      listarPastaDrive(pasta.id).then((r) => ativo && setLista({ carregando: false, erro: r.erro, itens: r.arquivos || [] }));
    } else if (planilha) {
      listarAbasPlanilha(planilha.id).then((abas) => ativo && setLista({
        carregando: false, itens: abas.filter((a) => !/^menu$/i.test(a.nome)).map((a) => ({ id: a.gid, nome: a.nome })),
      }));
    }
    return () => { ativo = false; };
  }, [pasta?.id, planilha?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Trocou o empreendimento no formulário: volta para a tabela dele.
  useEffect(() => setEscolhido(null), [emp?.nome]);

  useEffect(() => {
    const tecla = (e) => e.key === 'Escape' && onFechar();
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [onFechar]);

  const doEmpreendimento = useMemo(() => (emp?.nome ? tabelaDoEmpreendimento(lista.itens, emp.nome) : null), [lista.itens, emp?.nome]);
  const atual = lista.itens.find((x) => x.id === escolhido) || doEmpreendimento;
  const grupos = pasta ? agruparArquivos(lista.itens) : [{ nome: '', itens: [...lista.itens].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')) }];
  const rotulo = (x) => x.empreendimento || x.nome;
  const src = !atual ? null : pasta ? `https://drive.google.com/file/d/${atual.id}/preview` : urlAbaPlanilha(planilha.id, atual.id);
  const original = atual && pasta ? atual.url : analise?.urlOriginal;
  const naPagina = fonte ? `#/tabela-valores?${new URLSearchParams({ fonte: fonte.chave, ...(atual && pasta ? { tabela: atual.id } : {}), ...(atual && planilha ? { aba: atual.id } : {}) })}` : null;

  return (
    <aside className={`sim-tab${larga ? ' sim-tab--larga' : ''}`} aria-label="Tabela de valores">
      <header className="sim-tab__topo">
        <span className="sim-tab__icone"><Icon name="table" size={20} /></span>
        <div className="sim-tab__tit">
          <strong>Tabela de valores{fonte ? ` · ${fonte.rotulo}` : ''}</strong>
          <span>
            {atual ? rotulo(atual) : emp?.nome ? `Sem tabela reconhecida para ${emp.nome}` : 'Escolha a tabela'}
            {atual?.atualizadoEm && ` · atualizada em ${formatarDataHora(atual.atualizadoEm)}`}
          </span>
        </div>
        <button type="button" className="sim-tab__botao sim-tab__so-largo" onClick={() => setLarga((v) => !v)} aria-pressed={larga} title={larga ? 'Reduzir' : 'Ampliar'}>
          <Icon name={larga ? 'arrowRight' : 'arrowLeft'} size={17} />
        </button>
        <button type="button" className="sim-tab__botao" onClick={onFechar} aria-label="Fechar tabela"><Icon name="close" size={18} /></button>
      </header>

      {lista.itens.length > 0 && (
        <div className="sim-tab__barra">
          <select value={atual?.id || ''} onChange={(e) => setEscolhido(e.target.value)} aria-label="Escolher tabela">
            {!atual && <option value="">Escolha o empreendimento…</option>}
            {grupos.map((g) => (g.nome ? (
              <optgroup key={g.nome} label={`Linha ${g.nome}`}>{g.itens.map((x) => <option key={x.id} value={x.id}>{rotulo(x)}</option>)}</optgroup>
            ) : g.itens.map((x) => <option key={x.id} value={x.id}>{rotulo(x)}</option>)))}
          </select>
          {escolhido && doEmpreendimento && escolhido !== doEmpreendimento.id && (
            <button type="button" className="sim__link" onClick={() => setEscolhido(null)}>Voltar para {rotulo(doEmpreendimento)}</button>
          )}
          {original && <a className="sim__link" href={original} target="_blank" rel="noopener noreferrer"><Icon name="external" size={14} /> Abrir original</a>}
        </div>
      )}

      <div className="sim-tab__conteudo">
        {!fonte ? (
          <Aviso titulo="Nenhuma tabela cadastrada" texto="Cadastre o link da Tabela de valores em Admin › Tabela para ela aparecer aqui." />
        ) : semChave || (pasta && lista.erro) ? (
          <iframe className="sim-tab__frame" src={`https://drive.google.com/embeddedfolderview?id=${pasta.id}#list`} title="Tabelas" />
        ) : lista.carregando ? (
          <div className="sim-tab__carregando"><span className="visor__spinner" aria-hidden="true" /> Carregando tabelas…</div>
        ) : src ? (
          <>
            <div className="sim-tab__carregando sim-tab__carregando--fundo"><span className="visor__spinner" aria-hidden="true" /> Carregando tabela…</div>
            <iframe
              key={src}
              className="sim-tab__frame"
              src={src}
              title={`Tabela — ${rotulo(atual)}`}
              allow="fullscreen"
              sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-downloads"
            />
          </>
        ) : analise?.valido && analise.modo === 'iframe' && !pasta && !planilha ? (
          <iframe className="sim-tab__frame" src={analise.urlPreview} title="Tabela de valores" />
        ) : lista.itens.length ? (
          <Aviso titulo="Escolha a tabela" texto={emp?.nome ? `Não achei uma tabela com o nome de ${emp.nome}. Escolha no seletor acima.` : 'Escolha o empreendimento no seletor acima.'} />
        ) : (
          <Aviso titulo="Tabela indisponível aqui" texto="Não foi possível listar as tabelas." link={naPagina} />
        )}
      </div>
      {naPagina && <a className="sim-tab__rodape" href={naPagina} target="_blank" rel="noopener noreferrer"><Icon name="external" size={14} /> Abrir na página de tabelas</a>}
    </aside>
  );
}

function Aviso({ titulo, texto, link }) {
  return (
    <div className="sim-tab__aviso">
      <Icon name="table" size={26} />
      <strong>{titulo}</strong>
      <p>{texto}</p>
      {link && <a className="btn btn--ghost" href={link} target="_blank" rel="noopener noreferrer">Abrir a página de tabelas</a>}
    </div>
  );
}
