import katex from 'katex'
import { memo } from 'react'
import type { Model } from './engine/kernels'

function formula({ kernel: k, mu, link }: Model) {
  const lag = '(t-t_i)'
  const sign = k.kind === 'exponential' && k.alpha < 0 ? '-' : '+'
  let term: string
  if (k.kind === 'power') {
    term = k.c + '(1+' + lag + '/' + k.tau0 + ')^{-' + k.p + '}'
  } else {
    const exp = 'e^{-' + k.beta + lag + '}'
    term = k.kind === 'erlang' ? k.alpha + String.raw`\cdot ` + k.beta + '^2' + lag + exp
      : Math.abs(k.alpha) + exp
  }
  let expr = mu + sign + String.raw`\sum_{t_i<t} ` + term
  if (link === 'softplus') expr = String.raw`\operatorname{softplus}\!` + '(' + expr + ')'
  else if (sign === '-') expr = '[' + expr + ']_+'
  return String.raw`\lambda(t)=` + expr
}

export default memo(function Equation(props: { model: Model } | { tex: string }) {
  return <div className="formula" dangerouslySetInnerHTML={{
    __html: katex.renderToString('tex' in props ? props.tex : formula(props.model), { displayMode: true }),
  }} />
})
