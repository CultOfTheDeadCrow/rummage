use std::process::ExitCode;
use std::time::Instant;

use rummage_pipeline::cli::{self, Command};

mod fetch;

fn main() -> ExitCode {
    match cli::parse(std::env::args().skip(1)) {
        Err(usage) => {
            eprintln!("{usage}");
            ExitCode::from(2)
        }
        Ok(Command::Help) => {
            print!("{}", cli::USAGE);
            ExitCode::SUCCESS
        }
        Ok(Command::Fetch(opts)) => match fetch::run(&opts) {
            Ok(report) => {
                for line in &report.lines {
                    println!("{line}");
                }
                ExitCode::SUCCESS
            }
            Err(e) => {
                eprintln!("error: {e}");
                ExitCode::from(1)
            }
        },
        Ok(Command::Build(opts)) => {
            let started = Instant::now();
            match rummage_pipeline::build(&opts) {
                Ok(report) => {
                    for w in &report.warnings {
                        eprintln!("warning: {w}");
                    }
                    println!(
                        "build: {report} to {} in {:.1}s",
                        opts.output.display(),
                        started.elapsed().as_secs_f64()
                    );
                    ExitCode::SUCCESS
                }
                Err(e) => {
                    eprintln!("error: {e}");
                    ExitCode::from(1)
                }
            }
        }
    }
}
