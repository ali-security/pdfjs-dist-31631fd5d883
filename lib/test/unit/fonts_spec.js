/**
 * @licstart The following is the entire license notice for the
 * Javascript code in this page
 *
 * Copyright 2017 Mozilla Foundation
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 *
 * @licend The above is the entire license notice for the
 * Javascript code in this page
 */
'use strict';

var _fonts = require('../../core/fonts');

var _font_renderer = require('../../core/font_renderer');

var _font_loader = require('../../display/font_loader');

var _util = require('../../shared/util');

var checkProblematicCharRanges = function checkProblematicCharRanges() {
  function printRange(limits) {
    return '[' + limits.lower.toString('16').toUpperCase() + ', ' + limits.upper.toString('16').toUpperCase() + ')';
  }
  var numRanges = _fonts.ProblematicCharRanges.length;
  if (numRanges % 2 !== 0) {
    throw new Error('Char ranges must contain an even number of elements.');
  }
  var prevLimits,
      numChars = 0;
  for (var i = 0; i < numRanges; i += 2) {
    var limits = {
      lower: _fonts.ProblematicCharRanges[i],
      upper: _fonts.ProblematicCharRanges[i + 1]
    };
    if (!Number.isInteger(limits.lower) || !Number.isInteger(limits.upper)) {
      throw new Error('Range endpoints must be integers: ' + printRange(limits));
    }
    if (limits.lower < 0 || limits.upper < 0) {
      throw new Error('Range endpoints must be non-negative: ' + printRange(limits));
    }
    var range = limits.upper - limits.lower;
    if (range < 1) {
      throw new Error('Range must contain at least one element: ' + printRange(limits));
    }
    if (prevLimits) {
      if (limits.lower < prevLimits.lower) {
        throw new Error('Ranges must be sorted in ascending order: ' + printRange(limits) + ', ' + printRange(prevLimits));
      }
      if (limits.lower < prevLimits.upper) {
        throw new Error('Ranges must not overlap: ' + printRange(limits) + ', ' + printRange(prevLimits));
      }
    }
    prevLimits = {
      lower: limits.lower,
      upper: limits.upper
    };
    numChars += range;
  }
  var puaLength = _fonts.PRIVATE_USE_OFFSET_END + 1 - _fonts.PRIVATE_USE_OFFSET_START;
  if (numChars > puaLength) {
    throw new Error('Total number of chars must not exceed the PUA length.');
  }
  return {
    numChars: numChars,
    puaLength: puaLength,
    percentage: 100 * (numChars / puaLength)
  };
};
describe('Fonts', function () {
  it('checkProblematicCharRanges', function () {
    var EXPECTED_PERCENTAGE = 100;
    var result = checkProblematicCharRanges();
    expect(result.percentage).toBeLessThan(EXPECTED_PERCENTAGE);
  });
});
describe('Font paths', function () {
  var OPS = _util.FontRenderOps;
  var INJECTED_CODE = '0); c.injected = true; (0';
  function buildTrueTypeFont() {
    var cmap = [0, 0, 0, 1, 0, 3, 0, 1, 0, 0, 0, 12, 0, 4, 0, 24, 0, 0, 0, 2, 0, 2, 0, 0, 0, 0, 0x00, 0x41, 0, 0, 0x00, 0x41, 0xFF, 0xBF, 0, 0];
    var glyf = [0, 1, 0, 10, 0, 20, 0, 10, 0, 20, 0, 0, 0, 0, 0x37, 10, 20, 0];
    var loca = [0, 0, 0, 9];
    var tables = [['cmap', cmap], ['glyf', glyf], ['loca', loca]];
    var header = [0, 1, 0, 0, 0, tables.length, 0, 0, 0, 0, 0, 0];
    var offset = header.length + 16 * tables.length;
    var directory = [],
        data = [];
    tables.forEach(function (table) {
      var tag = table[0],
          bytes = table[1];
      for (var i = 0; i < 4; i++) {
        directory.push(tag.charCodeAt(i));
      }
      directory.push(0, 0, 0, 0);
      directory.push(offset >> 24 & 0xFF, offset >> 16 & 0xFF, offset >> 8 & 0xFF, offset & 0xFF);
      directory.push(0, 0, bytes.length >> 8 & 0xFF, bytes.length & 0xFF);
      data = data.concat(bytes);
      offset += bytes.length;
    });
    return new Uint8Array(header.concat(directory, data));
  }
  function createObjs(id, path) {
    return {
      get: function get(objId) {
        expect(objId).toEqual(id);
        return path;
      }
    };
  }
  function RecordingContext() {
    this.calls = [];
  }
  ['save', 'restore', 'transform', 'scale', 'translate', 'moveTo', 'lineTo', 'bezierCurveTo', 'quadraticCurveTo'].forEach(function (name) {
    RecordingContext.prototype[name] = function () {
      this.calls.push([name].concat(Array.prototype.slice.call(arguments)));
    };
  });
  it('should only emit numbers in the compiled font path', function () {
    var renderer = _font_renderer.FontRendererFactory.create({
      data: buildTrueTypeFont(),
      fontMatrix: [1, 0, 0, 1, 0, INJECTED_CODE]
    }, false);
    expect(renderer.getPathJs('A')).toEqual([OPS.SAVE, OPS.TRANSFORM, 1, 0, 0, 1, 0, 0, OPS.SCALE, OPS.MOVE_TO, 10, 20, OPS.LINE_TO, 10, 20, OPS.RESTORE]);
  });
  it('should not run code injected through the font matrix', function () {
    var renderer = _font_renderer.FontRendererFactory.create({
      data: buildTrueTypeFont(),
      fontMatrix: [1, 0, 0, 1, 0, INJECTED_CODE]
    }, false);
    var font = new _font_loader.FontFaceObject({ loadedName: 'g_d0_f1' }, { isEvalSupported: true });
    var ctx = new RecordingContext();
    font.getPathGenerator(createObjs('g_d0_f1_path_A', renderer.getPathJs('A')), 'A')(ctx, 12);
    expect(ctx.injected).toBeUndefined();
    expect(ctx.calls).toEqual([['save'], ['transform', 1, 0, 0, 1, 0, 0], ['scale', 12, -12], ['moveTo', 10, 20], ['lineTo', 10, 20], ['restore']]);
  });
  it('should not evaluate font path data received from the worker', function () {
    var path = [OPS.SAVE, OPS.TRANSFORM, 0.001, 0, 0, 0.001, 0, INJECTED_CODE, OPS.SCALE, OPS.MOVE_TO, 1, 2, OPS.BEZIER_CURVE_TO, 1, 2, 3, 4, 5, 6, OPS.QUADRATIC_CURVE_TO, 7, 8, 9, 10, OPS.SAVE, OPS.TRANSLATE, 11, 12, OPS.LINE_TO, 13, 14, OPS.RESTORE, OPS.RESTORE];
    var font = new _font_loader.FontFaceObject({ loadedName: 'g_d0_f2' }, { isEvalSupported: true });
    var ctx = new RecordingContext();
    font.getPathGenerator(createObjs('g_d0_f2_path_B', path), 'B')(ctx, 10);
    expect(ctx.injected).toBeUndefined();
    expect(ctx.calls).toEqual([['save'], ['transform', 0.001, 0, 0, 0.001, 0, INJECTED_CODE], ['scale', 10, -10], ['moveTo', 1, 2], ['bezierCurveTo', 1, 2, 3, 4, 5, 6], ['quadraticCurveTo', 7, 8, 9, 10], ['save'], ['translate', 11, 12], ['lineTo', 13, 14], ['restore'], ['restore']]);
  });
  it('should draw nothing for an empty font path', function () {
    var font = new _font_loader.FontFaceObject({ loadedName: 'g_d0_f3' }, {});
    var ctx = new RecordingContext();
    font.getPathGenerator(createObjs('g_d0_f3_path_C', ''), 'C')(ctx, 10);
    expect(ctx.calls).toEqual([]);
  });
});