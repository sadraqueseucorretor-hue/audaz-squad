import { useEffect, useMemo, useRef, useState } from 'react';
import { normalizar } from '../utils/format.js';
import { textoEntrega } from '../utils/disponibilidade.js';

// Busca de empreendimento do Bora Vender (usada na Disponibilidade e no Simulador Audaz).
const rotuloEmp = (e) => (e.bairro ? `${e.nome} — ${e.bairro}` : e.nome);

// Campo de busca com sugestões: digite parte do nome ou do bairro (sem precisar de acento).
// Setas ↑/↓ navegam, Enter escolhe, Esc fecha.
export default function BuscaEmpreendimento({
  empreendimentos, selecionado, onEscolher, textoInicial = '', entregaDe = () => null, rotulo = 'Empreendimento', id = 'busca-emp',
}) {
  const escolhido = empreendimentos.find((e) => String(e.id) === String(selecionado));
  const [texto, setTexto] = useState(escolhido ? rotuloEmp(escolhido) : textoInicial);
  const [aberto, setAberto] = useState(false);
  const [ativo, setAtivo] = useState(0);
  const lista = useRef(null);

  // Quando a escolha muda por fora (ex.: veio de outro empreendimento pelo link), o campo acompanha.
  useEffect(() => {
    setTexto(escolhido ? rotuloEmp(escolhido) : textoInicial);
  }, [escolhido?.id, textoInicial]); // eslint-disable-line react-hooks/exhaustive-deps

  const resultados = useMemo(() => {
    const ordenados = [...empreendimentos].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    // Com um empreendimento escolhido e o texto igual a ele, mostra a lista toda para facilitar a troca.
    if (escolhido && texto === rotuloEmp(escolhido)) return ordenados;
    const partes = normalizar(texto).split(/\s+/).filter(Boolean);
    return ordenados.filter((e) => {
      const alvo = normalizar(`${e.nome} ${e.bairro || ''}`);
      return partes.every((p) => alvo.includes(p));
    });
  }, [empreendimentos, texto, escolhido]);

  useEffect(() => {
    lista.current?.children[ativo]?.scrollIntoView({ block: 'nearest' });
  }, [ativo]);

  function escolher(e) {
    onEscolher(String(e.id));
    setTexto(rotuloEmp(e));
    setAberto(false);
  }

  function teclas(ev) {
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      ev.preventDefault();
      setAberto(true);
      const passo = ev.key === 'ArrowDown' ? 1 : -1;
      setAtivo((i) => (resultados.length ? (i + passo + resultados.length) % resultados.length : 0));
    } else if (ev.key === 'Enter') {
      if (aberto && resultados[ativo]) {
        ev.preventDefault();
        escolher(resultados[ativo]);
      }
    } else if (ev.key === 'Escape') {
      setAberto(false);
    }
  }

  return (
    <div className="campo busca-emp">
      <label htmlFor={id}>{rotulo}</label>
      <div className="busca-emp__caixa">
        <input
          id={id}
          type="search"
          role="combobox"
          aria-expanded={aberto}
          aria-controls={`${id}-lista`}
          aria-autocomplete="list"
          aria-activedescendant={aberto && resultados[ativo] ? `busca-emp-${resultados[ativo].id}` : undefined}
          autoComplete="off"
          placeholder="Pesquisar por nome ou bairro…"
          value={texto}
          onChange={(ev) => {
            setTexto(ev.target.value);
            setAtivo(0);
            setAberto(true);
          }}
          onFocus={(ev) => {
            ev.target.select();
            setAberto(true);
          }}
          onClick={() => setAberto(true)}
          onBlur={() => setTimeout(() => setAberto(false), 120)}
          onKeyDown={teclas}
        />
        {aberto && (
          <ul className="busca-emp__lista" id={`${id}-lista`} role="listbox" ref={lista}>
            {resultados.length === 0 ? (
              <li className="busca-emp__vazio">Nenhum empreendimento encontrado.</li>
            ) : (
              resultados.map((e, i) => (
                <li
                  key={e.id}
                  id={`busca-emp-${e.id}`}
                  role="option"
                  aria-selected={i === ativo}
                  className={i === ativo ? 'ativo' : ''}
                  onMouseDown={(ev) => ev.preventDefault()}
                  onMouseEnter={() => setAtivo(i)}
                  onClick={() => escolher(e)}
                >
                  <strong>{e.nome}</strong>
                  {(e.bairro || entregaDe(e)) && (
                    <small>{[e.bairro, entregaDe(e) && `Entrega ${textoEntrega(entregaDe(e).texto)}`].filter(Boolean).join(' · ')}</small>
                  )}
                </li>
              ))
            )}
          </ul>
        )}
      </div>
    </div>
  );
}
