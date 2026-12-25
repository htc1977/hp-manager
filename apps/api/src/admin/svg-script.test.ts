import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { svgContainsScript } from './svg-script';

const inkscape = `<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<svg
   xmlns="http://www.w3.org/2000/svg"
   xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape"
   xmlns:sodipodi="http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd"
   inkscape:version="1.3.2"
   sodipodi:docname="Logo.svg"
   contentScriptType="text/ecmascript"
   width="80"
   height="32"
   viewBox="0 0 80 32">
  <sodipodi:namedview inkscape:pageopacity="0.0" inkscape:document-units="mm" />
  <metadata>
    <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
      <cc:Work rdf:about="" xmlns:cc="http://creativecommons.org/ns#">
        <dc:format xmlns:dc="http://purl.org/dc/elements/1.1/">image/svg+xml</dc:format>
        <dc:title xmlns:dc="http://purl.org/dc/elements/1.1/">Praxislogo</dc:title>
      </cc:Work>
    </rdf:RDF>
  </metadata>
  <desc>script im Titel, ohne Skript-Element</desc>
  <rect width="80" height="32" fill="#8a5a2a"/>
</svg>`;

describe('svgContainsScript', () => {
  it('lässt Inkscape-SVG, Metadaten und das Wort script zu', () => {
    assert.equal(svgContainsScript(inkscape), false);
    assert.equal(
      svgContainsScript('<svg xmlns="http://www.w3.org/2000/svg"><desc>script</desc></svg>'),
      false,
    );
    assert.equal(svgContainsScript('<svg xmlns="http://www.w3.org/2000/svg"></svg>'), false);
  });

  it('erkennt script-Elemente, javascript: und Event-Handler', () => {
    assert.equal(svgContainsScript('<svg><script>alert(1)</script></svg>'), true);
    assert.equal(svgContainsScript('<svg><SCRIPT SRC="x.js"></SCRIPT></svg>'), true);
    assert.equal(svgContainsScript('<svg onload="alert(1)"></svg>'), true);
    assert.equal(svgContainsScript('<svg><rect onclick="alert(1)" /></svg>'), true);
    assert.equal(svgContainsScript('<svg><a href="javascript:alert(1)"></a></svg>'), true);
  });
});
