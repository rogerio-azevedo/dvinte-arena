import { describe, expect, test } from "vitest";
import { OnlinePresentationCursor } from "./online-presentation";

describe("online visual synchronization",()=>{
 test("live snapshots increment and duplicates do not requeue; missed versions snap",()=>{
  const cursor=new OnlinePresentationCursor();
  expect(cursor.accept(9)).toEqual({apply:true,epoch:0});
  expect(cursor.accept(9)).toEqual({apply:false,epoch:0});
  expect(cursor.accept(10)).toEqual({apply:true,epoch:0});
  expect(cursor.accept(13)).toEqual({apply:true,epoch:1});
  expect(cursor.accept(12)).toEqual({apply:false,epoch:1});
  expect(cursor.accept(14)).toEqual({apply:true,epoch:1});
 });
 test("hidden/offline snapshots snap and waking with the same version discards any animation queue",()=>{
  const cursor=new OnlinePresentationCursor();
  cursor.accept(1);
  cursor.suspend();
  expect(cursor.accept(2,true)).toEqual({apply:true,epoch:1});
  expect(cursor.accept(3,true)).toEqual({apply:true,epoch:2});
  expect(cursor.accept(3,true)).toEqual({apply:false,epoch:2});
  expect(cursor.accept(3,false)).toEqual({apply:true,epoch:3});
  expect(cursor.accept(4)).toEqual({apply:true,epoch:3});
  cursor.suspend();
  expect(cursor.accept(3)).toEqual({apply:false,epoch:3});
  expect(cursor.accept(5)).toEqual({apply:true,epoch:4});
 });
});
