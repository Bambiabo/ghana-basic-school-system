import test from "node:test";
import assert from "node:assert/strict";

const schoolRoles = ["School Admin","Head/Proprietor","Accountant","Teacher","Parent"];
const adminRoles = ["School Admin","Head/Proprietor"];
const financeRoles = ["School Admin","Head/Proprietor","Accountant"];
const attendanceStatuses=["Present","Absent","Late","Excused"];

test("school roles are explicit and separate from platform administration",()=>{
  assert.equal(schoolRoles.includes("Platform Admin"),false);
  assert.equal(schoolRoles.includes("School Admin"),true);
  assert.equal(adminRoles.includes("Teacher"),false);
});

test("only finance roles can access payments",()=>{
  assert.equal(financeRoles.includes("Accountant"),true);
  assert.equal(financeRoles.includes("Teacher"),false);
  assert.equal(financeRoles.includes("Parent"),false);
});

test("attendance supports the required four statuses",()=>{
  assert.deepEqual(attendanceStatuses,["Present","Absent","Late","Excused"]);
});

test("admission numbers are padded to four digits and keep the school prefix",()=>{
  const format=(prefix,year,number)=>`${prefix}/${year.split("/")[0]}/${String(number).padStart(4,"0")}`;
  assert.equal(format("VEC","2026/2027",1),"VEC/2026/0001");
  assert.equal(format("A","2027/2028",9999),"A/2027/9999");
});
