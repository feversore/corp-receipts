import React from 'react'

export function CategoryIcon({ name }) {
  return <span className={'category-icon '+name} aria-hidden="true"><span className={'icon app-icon icon-'+name}/></span>
}
