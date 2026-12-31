import test from 'node:test';
import assert from 'node:assert/strict';
import { bankName, creditUnionName, sameAddress, streetCase, cityName, townName, shortPath, parseCsv, titleCase } from '../tools/lib.mjs';

test('bank names are shortened', () => {
  assert.equal(bankName('JPMorgan Chase Bank, National Association'), 'Chase');
  assert.equal(bankName('Union Savings and Loan Association'), 'Union Savings & Loan');
  assert.equal(bankName('The Friendship State Bank'), 'Friendship State Bank');
  assert.equal(bankName('Lake City Bank'), 'Lake City Bank');
  assert.equal(bankName('Merchants Bank of Indiana'), 'Merchants Bank of Indiana');
  assert.equal(bankName('Citizens State Bank of New Castle, Indiana'), 'Citizens State Bank of New Castle');
  assert.equal(bankName('Wayne Bank and Trust Co.'), 'Wayne Bank & Trust');
  assert.equal(bankName('First Farmers Bank and Trust Company'), 'First Farmers Bank & Trust');
});
test('credit union names', () => {
  assert.equal(creditUnionName('FAMILY HORIZONS'), 'Family Horizons Credit Union');
  assert.equal(creditUnionName('FORUM'), 'FORUM Credit Union');
  assert.equal(creditUnionName('CREDIT UNION 1'), 'Credit Union 1');
  assert.equal(creditUnionName('PARTNERS 1ST'), 'Partners 1st Credit Union');
  assert.equal(creditUnionName('A.S.H. EMPLOYEES'), 'A.S.H. Employees Credit Union');
  assert.equal(titleCase('MCCORDSVILLE'), 'McCordsville');
});
test('wrong side of town is refused', () => {
  assert.equal(sameAddress('1234 N State St', '1234 S STATE ST, GREENFIELD, IN, 46140'), false);
  assert.equal(sameAddress('216 W Muskegon Dr', '216 W MUSKEGON DR, GREENFIELD, IN, 46140'), true);
  assert.equal(sameAddress('2057 North State Street', '2057 N STATE ST, GREENFIELD, IN, 46140'), true);
  assert.equal(sameAddress('500 Main St', '500 E MAIN ST, X, IN'), false);
  assert.equal(sameAddress('5783 W US Highway 52', '5783 W US HWY 52, NEW PALESTINE, IN'), true);
  assert.equal(sameAddress('100 Third Street, Suite 4', '100 3RD ST, X, IN'), true);
  assert.equal(sameAddress('100 N 3rd St', '101 N 3RD ST, X, IN'), false);
  assert.equal(sameAddress('12 Oak Dr', '12 OAK LN, X, IN'), false);
  assert.equal(sameAddress('1505 W Main St', '1505 MAIN ST, MITCHELL, IN', true), true);
  assert.equal(sameAddress('1505 W Main St', '1505 MAIN ST, MITCHELL, IN', false), false);
  assert.equal(sameAddress('1234 N State St', '1234 S STATE ST, GREENFIELD, IN', true), false);
  assert.equal(sameAddress('1404 Lincolnway', '1404 E LINCOLNWAY, VALPARAISO, IN', true), false);
  assert.equal(sameAddress('1139 County Rd 17', '1139 CO RD 17, ELKHART, IN'), true);
  assert.equal(sameAddress('1122 Veterans Pkwy', "1122 VETERAN'S PKWY, CLARKSVILLE, IN"), true);
});
test('streets and towns', () => {
  assert.equal(streetCase('216 WEST MUSKEGON DRIVE'), '216 W Muskegon Dr');
  assert.equal(streetCase('100 W 3RD ST'), '100 W 3rd St');
  assert.equal(cityName('MC CORDSVILLE'), 'McCordsville');
  assert.equal(cityName('SOUTH BEND'), 'South Bend');
  assert.equal(townName('Indianapolis', '46227-1234'), 'Indianapolis (south)');
  assert.equal(townName('Marion', '46952'), 'Marion');
});
test('short path through a line of points', () => {
  const x = [0, 5, 1, 4, 2, 3];
  const o = shortPath(6, (a, b) => Math.abs(x[a] - x[b])).map((i) => x[i]);
  assert.deepEqual(o[0] < o[5] ? o : o.reverse(), [0, 1, 2, 3, 4, 5]);
});
test('csv', () => assert.deepEqual(parseCsv('a,"b, ""c""",d\n1,2,3\n'), [['a', 'b, "c"', 'd'], ['1', '2', '3']]));
