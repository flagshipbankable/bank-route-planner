-- Driving speeds for the road times. Starts from OSRM's standard car settings,
-- which plan on 80% of the speed limit everywhere. That's too slow for
-- Indiana's highways, so each kind of road gets its own correction, tuned
-- against real drives (tools/reference-drives.json).
package.path = '/opt/?.lua;' .. package.path
local car = require('car')

local function number(name, usual) return tonumber(os.getenv(name) or '') or usual end
local faster = {
  motorway = number('F_MOTORWAY', 1.27), motorway_link = 1.1,
  trunk = number('F_TRUNK', 1.15), trunk_link = 1.1,
  primary = number('F_PRIMARY', 1.2), secondary = number('F_SECONDARY', 1.2),
  tertiary = number('F_SMALL', 1.0), unclassified = number('F_SMALL', 1.0), residential = number('F_SMALL', 1.0),
}

local standard = car.process_way
car.process_way = function(profile, way, result, relations)
  standard(profile, way, result, relations)
  local f = faster[way:get_value_by_key('highway')]
  if not f then return end
  for _, key in ipairs({ 'forward_speed', 'backward_speed', 'forward_rate', 'backward_rate' }) do
    if result[key] and result[key] > 0 then result[key] = result[key] * f end
  end
end
return car
