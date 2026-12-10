Pod::Spec.new do |s|
  s.name           = 'AfribitCrashRecorder'
  s.version        = '0.1.0'
  s.summary        = 'Keeps the last crash on the phone'
  s.description    = 'Writes the last uncaught exception to a file in the app, so a person can send it without a computer.'
  s.author         = 'Afribit Africa'
  s.homepage       = 'https://afribit.africa'
  s.license        = 'UNLICENSED'
  s.platforms      = { :ios => '15.1' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.{h,m,swift}'
end
