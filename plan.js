'use strict';
// Fond « Clair » dessiné pour l'appli (données OpenFreeMap / OpenStreetMap).
const PLAN_STYLE = (() => {
  const src = {source:'omt'};
  const is = (k, ...v) => ['in', ['get', k], ['literal', v]];
  const w = (...s) => ['interpolate', ['exponential', 1.5], ['zoom'], ...s];
  const fill = (id, layer, color, filter) => ({id, type:'fill', ...src, 'source-layer':layer, ...(filter && {filter}), paint:{'fill-color':color}});
  const line = (id, classes, color, width, minzoom = 0) => ({id, type:'line', ...src, 'source-layer':'transportation', minzoom,
    filter:is('class', ...classes), layout:{'line-cap':'round', 'line-join':'round'}, paint:{'line-color':color, 'line-width':width}});
  const name = ['coalesce', ['get','name:fr'], ['get','name:latin'], ['get','name']];
  const place = (id, classes, size, color, minzoom, maxzoom, font = 'Noto Sans Regular') => ({id, type:'symbol', ...src, 'source-layer':'place', minzoom, ...(maxzoom && {maxzoom}),
    filter:is('class', ...classes),
    layout:{'text-field':name, 'text-font':[font], 'text-size':size, 'text-padding':8, 'symbol-sort-key':['get','rank']},
    paint:{'text-color':color, 'text-halo-color':'rgba(255,255,255,.9)', 'text-halo-width':1.4}});
  return {version:8,
    glyphs:'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources:{omt:{type:'vector', url:'https://tiles.openfreemap.org/planet'}},
    layers:[
      {id:'sol', type:'background', paint:{'background-color':'#f6f4ee'}},
      fill('bois', 'landcover', '#cfe8c0', is('class','wood','grass')),
      fill('parcs', 'park', 'rgba(190,226,170,.45)'),
      fill('ville', 'landuse', '#efece6', is('class','residential','suburb','neighbourhood')),
      fill('aeroports', 'aeroway', '#e4e2ea', ['==', ['geometry-type'], 'Polygon']),
      fill('eau', 'water', '#a6d4f2'),
      {id:'rivieres', type:'line', ...src, 'source-layer':'waterway', paint:{'line-color':'#a6d4f2', 'line-width':w(8,.6,14,4)}},
      {id:'pistes', type:'line', ...src, 'source-layer':'aeroway', filter:is('class','runway','taxiway'), paint:{'line-color':'#c5c3d1', 'line-width':w(9,1,15,22)}},
      line('rues', ['minor','service','tertiary'], '#ffffff', w(11,.6,16,9), 11),
      line('routes-bord', ['primary','secondary'], '#e3ddd0', w(7,1.2,16,15), 7),
      line('routes', ['primary','secondary'], '#ffffff', w(7,.6,16,12), 7),
      line('autoroutes-bord', ['motorway','trunk'], '#e9b94f', w(5,1.2,16,18), 5),
      line('autoroutes', ['motorway','trunk'], '#fbdc85', w(5,.6,16,15), 5),
      {id:'regions', type:'line', ...src, 'source-layer':'boundary', filter:['all', ['==',['get','admin_level'],4], ['!=',['get','maritime'],1]], paint:{'line-color':'#c9c3cf', 'line-width':1, 'line-dasharray':[3,2]}},
      {id:'pays', type:'line', ...src, 'source-layer':'boundary', filter:['all', ['==',['get','admin_level'],2], ['!=',['get','maritime'],1]], paint:{'line-color':'#a79fb0', 'line-width':1.4}},
      place('villages', ['village'], 12, '#6b6b70', 11),
      place('communes', ['town'], 13, '#55555a', 8.5),
      place('villes', ['city'], w(4,12,12,20), '#1c1c1e', 4, 15, 'Noto Sans Bold'),
      place('pays-noms', ['country'], w(2,11,6,18), '#6d6d72', 2, 7, 'Noto Sans Bold')
    ]};
})();
