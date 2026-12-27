import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {validateReviewedEntry,reviewedJobs} from './import_scanner_reviewed_views.mjs';

const raw=Buffer.from('reviewed-original');
const sha256=createHash('sha256').update(raw).digest('hex');
const kit=(codigo,code,file)=>({codigo,composicao:code+': 02 PC',pastas_fotos:[codigo],imagens:['private/fotos/'+file]});
const kits=[kit('KIT10116','0912','kit116-05.webp'),kit('KIT10117','0912A','kit117-05.webp')];
const entry={codes:['0912','0912A'],kits:['KIT10116','KIT10117'],file:'kit116-05.webp',sha256,box:[.3,.3,.65,.7],proof:'Foto compartilhada conferida'};

test('família exige composições de uma única peça e todos os códigos declarados',()=>{
  assert.equal(validateReviewedEntry(entry,kits).source,'private/fotos/kit116-05.webp');
  assert.throws(()=>validateReviewedEntry({...entry,codes:['0912']},kits),/Composição/);
  assert.throws(()=>validateReviewedEntry(entry,[{...kits[0],composicao:'0912: 2 PC; 0001: 2 PC'},kits[1]]),/Composição/);
  assert.throws(()=>validateReviewedEntry({...entry,file:'../kit116-05.webp'},kits),/inválido/);
});

test('fonte mudada ou fotografias diferentes não ganham a mesma família',async()=>{
  assert.equal((await reviewedJobs([entry],kits,{read:async()=>raw})).length,1);
  await assert.rejects(reviewedJobs([{...entry,sha256:'0'.repeat(64)}],kits,{read:async()=>raw}),/fotografia mudou/);
  await assert.rejects(reviewedJobs([entry],kits,{read:async file=>file.includes('kit117')?Buffer.from('different'):raw}),/mesma foto/);
});

test('máscara fica dentro do recorte e participa da identidade da referência',async()=>{
  assert.throws(()=>validateReviewedEntry({...entry,exclusions:[[0,0,1,1]]},kits),/Exclusão/);
  const before=(await reviewedJobs([entry],kits,{read:async()=>raw}))[0];
  const after=(await reviewedJobs([{...entry,exclusions:[[.6,.6,.65,.7]]}],kits,{read:async()=>raw}))[0];
  assert.notEqual(before.id,after.id);
});

test('a byte-identical gallery outside declared kits is quarantined when code, supplier or composition differs',async()=>{
  for(const extra of [kit('KIT10554','PN11119','kit554-05.webp'),{...kit('KIT10115','0912','kit115-05.webp'),composicao:''},
    {...kit('KIT10555','0912','kit555-05.webp'),composicao:'PAUSE: 0912: 2 PC'}]){
    const [job]=await reviewedJobs([entry],[...kits,extra],{read:async()=>raw});
    assert(job.quarantined);assert.equal(job.quarantined.conflicts[0].kit,extra.codigo);
  }
});

test('an unrelated different source photo does not quarantine a valid shared family',async()=>{
  const [job]=await reviewedJobs([entry],[...kits,kit('KIT10554','PN11119','kit554-05.webp')],
    {read:async file=>file.includes('kit554')?Buffer.from('other part original'):raw});
  assert.equal(job.quarantined,null);
  const [explicit]=await reviewedJobs([{...entry,quarantined:{reason:'Conferência física pendente'}}],kits,{read:async()=>raw});
  assert.equal(explicit.quarantined.reason,'Conferência física pendente');
});
