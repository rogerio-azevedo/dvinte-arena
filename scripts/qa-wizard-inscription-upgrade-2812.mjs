// Compare exact released 35 migrations with private 40-migration candidate.
// Use only a freshly created database with this dedicated loopback name.
import assert from "node:assert/strict";
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,copyFileSync,rmSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {Pool} from "pg";
import {drizzle} from "drizzle-orm/node-postgres";
import {migrate} from "drizzle-orm/node-postgres/migrator";
const url=new URL(process.env.DATABASE_URL??"");
assert.equal(url.hostname,"127.0.0.1");
assert.equal(url.pathname,"/dvinte_grimorio_upgrade_final_qa");
const pool=new Pool({connectionString:url.toString()});
const old=mkdtempSync(join(tmpdir(),"dvinte-wizard-upgrade."));
try{
 const tables=await pool.query("SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE'");
 assert.equal(tables.rows[0].n,0,"DB must start empty");
 const journal=JSON.parse(readFileSync("drizzle/meta/_journal.json","utf8"));
 assert.equal(journal.entries.length,40); assert.equal(journal.entries[33].tag,"0033_gm_session_participation_absence");assert.equal(journal.entries[34].tag,"0034_gm_peer_delegation");
 const base={...journal,entries:journal.entries.slice(0,35)};
 mkdirSync(join(old,"meta"));writeFileSync(join(old,"meta/_journal.json"),JSON.stringify(base));
 for(const e of base.entries)copyFileSync(join("drizzle",e.tag+".sql"),join(old,e.tag+".sql"));
 await migrate(drizzle(pool),{migrationsFolder:old});
 await pool.query(`INSERT INTO "user" (id,name,email) VALUES ('qa-gm','Synthetic GM','qa-gm@example.invalid'),('qa-player','Synthetic Wizard','qa-player@example.invalid');
 INSERT INTO "character"(id,owner_id,name,race_id,class_id,level,xp,build) VALUES ('qa-char','qa-player','Wizard','human','wizard',5,10000,'{"id":"qa-char","goldCp":25000,"grimoire":{"spellbook":["magic-missile"]}}');
 INSERT INTO gm_campaign(id,owner_id,title,status,settings) VALUES ('qa-c','qa-gm','Synthetic','active','{}');
 INSERT INTO gm_hero(id,campaign_id,owner_id,source_character_id,name,class_id,level,build,vitals) VALUES ('qa-hero','qa-c','qa-player','qa-char','Wizard','wizard',5,'{"id":"qa-hero","goldCp":25000,"grimoire":{"spellbook":["magic-missile"]}}','{"currentHp":12,"spellRestEpoch":3}');
 INSERT INTO gm_session(id,campaign_id,opened_by,title,scene) VALUES ('qa-session','qa-c','qa-gm','Synthetic session','{"explorationClock":{"elapsedSeconds":120,"elapsedMinutes":2}}');`);
 const snap=async()=>{const o={};for(const t of ["user","character","gm_campaign","gm_hero","gm_session"])o[t]=(await pool.query(`SELECT to_jsonb(q)-'wizard_downtime_hold_id' AS r FROM "${t}" q ORDER BY id`)).rows;return o;};
 const ledger=async()=>(await pool.query("SELECT hash,created_at FROM drizzle.__drizzle_migrations ORDER BY id")).rows;
 const before=await snap(),oldLedger=await ledger();assert.equal(oldLedger.length,35);
 await migrate(drizzle(pool),{migrationsFolder:"drizzle"});assert.deepEqual(await snap(),before);
 const afterLedger=await ledger();assert.equal(afterLedger.length,40);assert.deepEqual(afterLedger.slice(0,35),oldLedger);
 assert.deepEqual((await pool.query("SELECT wizard_downtime_hold_id FROM gm_hero WHERE id='qa-hero'")).rows,[{wizard_downtime_hold_id:null}]);
 await pool.query("UPDATE gm_hero SET vitals=jsonb_set(vitals,'{currentHp}','13') WHERE id='qa-hero'");
 assert.equal((await pool.query("SELECT vitals->>'currentHp' AS hp FROM gm_hero WHERE id='qa-hero'")).rows[0].hp,"13");
 await pool.query("UPDATE gm_session SET revision=2 WHERE id='qa-session'");
 assert.equal((await pool.query("SELECT revision FROM gm_session WHERE id='qa-session'")).rows[0].revision,2);
 await migrate(drizzle(pool),{migrationsFolder:"drizzle"});assert.deepEqual(await ledger(),afterLedger);
 for(const t of ["gm_wizard_resource_hold","gm_wizard_study_evidence","gm_wizard_inscription_commit"])assert.equal((await pool.query(`SELECT count(*)::int AS n FROM ${t}`)).rows[0].n,0);
 console.log("PASS: upgrade 35→40, released hashes + 5 seeded tables unchanged, NULL hold, old writers permitted, repeated migration idempotent, pilot tables empty.");
}finally{await pool.end();rmSync(old,{recursive:true,force:false});}
